// 셀프자산관리 history — 과거 잔액 복원(뱅샐 가계부 내역 역산)과 원가 기준 추정 순자산. 브라우저와 Node(검증용) 공용, 외부 라이브러리 없음.
// 원리: 뱅샐 내보내기의 잔액은 '내보낸 시각'의 값 하나뿐이다. 그 잔액에서 이후 입출금을 거꾸로 빼면 과거 월말 잔액이 나온다.
//       분류(수입·지출·이체)는 쓰지 않고 날짜·금액 부호·결제수단(어느 계좌인지)만 쓴다.
import { snapshotMonth, snapshotSummary, samePlace, estateFromEvents, BS_GROUPS, depositShare } from './core.js';

const hxPad = (n) => String(n).padStart(2, '0');
const hxAddM = (ym, n) => {
  let [y, m] = ym.split('-').map(Number);
  m += n;
  y += Math.floor((m - 1) / 12);
  m = ((((m - 1) % 12) + 12) % 12) + 1;
  return `${y}-${hxPad(m)}`;
};
const hxDiffM = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
const hxEnd = (ym) => `${ym}-${hxPad(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate())}T23:59`;
const hxName = (s) => String(s || '').replace(/\s+/g, '');
const hxDay = (d) => Math.floor(Date.parse(`${d.slice(0, 10)}T00:00:00Z`) / 864e5);

// ───────── 스냅샷의 실제 시점 ─────────
/** 스냅샷 잔액의 실제 시점: 뱅샐에서 내보낸 시각(없으면 기준월 말) */
export const snapAsOf = (s) => (s.exportedAt ? s.exportedAt.slice(0, 16) : hxEnd(s.month));
/** 내보낸 시각으로 본 기준월(1~7일이면 전월) */
export const snapNaturalMonth = (s) => (s.exportedAt ? snapshotMonth(s.exportedAt) : s.month);
/** 기준월이 내보낸 달과 두 달 이상 어긋난 스냅샷: 잔액은 내보낸 날 값이라 그 달의 자산으로 볼 수 없다 */
export const snapMisdated = (s) => Math.abs(hxDiffM(s.month, snapNaturalMonth(s))) > 1;
/**
 * 화면·계산에 쓰는 스냅샷 목록. 기준월이 어긋난 스냅샷은 내보낸 달로 바로잡고, 같은 달이 여럿이면 가장 늦게 내보낸 것을 쓴다.
 * 반환 { list[], fixed[{label, month, exportedAt, source}] } — 저장된 데이터는 바꾸지 않는다.
 */
export function effectiveSnapshots(snaps = []) {
  const by = new Map(), fixed = [];
  for (const s of snaps) {
    const mis = snapMisdated(s);
    const month = mis ? snapNaturalMonth(s) : s.month;
    if (mis) fixed.push({ label: s.month, month, exportedAt: s.exportedAt, source: s.source || '' });
    const cur = by.get(month);
    if (!cur || (s.exportedAt || '') > (cur.exportedAt || '')) by.set(month, mis ? { ...s, month, labelMonth: s.month } : s);
  }
  return { list: [...by.values()].sort((a, b) => a.month.localeCompare(b.month)), fixed };
}

// ───────── 계좌 잔액 복원 ─────────
const HX_CARD = /카드|card|체크|신용/i;
const HX_PAY = /페이|pay|머니|포인트|point|캐시|상품권/i;
/** 은행 계좌에서 나간 돈이 다른 자산군으로 옮겨 간 것으로 보는 이체(내용 기준). 그 자산군의 과거 값을 그만큼 줄인다 */
const HX_FLOW = [
  ['투자', /증권|키움|미래에셋|한국투자|NH투자|업비트|빗썸|코인원|코빗|두나무|ISA|CMA|위탁/i],
  ['연금', /연금|IRP|퇴직/i],
];
/** 이름은 비슷하지만 자산 이동이 아닌 것: 보험료(○○생명·화재), 국민연금 납부 */
const HX_NOT_FLOW = /생명|화재|손해|손보|보험|국민연금/;

/** rows(날짜 오름차순)에서 각 달 말 이후 ~ at 이하 금액 합. monthsDesc는 내림차순 */
function hxAfter(rows, at, monthsDesc, val = (r) => r.a) {
  let i = rows.length - 1, acc = 0;
  const out = new Map();
  while (i >= 0 && rows[i].d > at) i--;
  for (const m of monthsDesc) {
    const end = hxEnd(m);
    while (i >= 0 && rows[i].d > end) { acc += val(rows[i]); i--; }
    out.set(m, acc);
  }
  return out;
}
/** 스냅샷의 복원 대상 계좌(현금성·저축 자산). 이름이 같은 계좌는 합친다(결제수단 이름만으로는 구분할 수 없음) */
function hxAccounts(snap, groups) {
  const m = new Map();
  for (const a of snap.accounts || []) {
    if (a.side !== 'asset' || !groups.includes(a.group)) continue;
    const k = hxName(a.name);
    const o = m.get(k) || { k, name: a.name, group: a.group, amount: 0, n: 0, dup: false };
    o.amount += a.amount; o.n++; if (a.dup) o.dup = true;
    m.set(k, o);
  }
  return m;
}

/**
 * snaps: effectiveSnapshots().list, ledger: 뱅샐 가계부 내역 {d,m,t,c,n,a,p}.
 * 반환 {
 *   ok, stop·notes(복원하지 못한 이유), gap(내역이 끊긴 달), from, to(복원한 달 범위), ledgerFrom, ledgerTo,
 *   months[{ month, anchor(기준 스냅샷 월), at, bal{내역이 있는 계좌키: 월말 잔액}, flowAfter{투자, 연금} }] (오름차순, 실제 스냅샷이 없는 달만),
 *   accounts[{ k, name, group, method('ledger'|'static'), rows, amount, dup }],
 *   flowByMonth{투자{월: 순이체}, 연금{…}}, unmatched[{ name, kind, rows, in, out }], checks[{ from, to, rows[], abs, base }], negatives[{ name, min, month, now }](복원 잔액이 음수가 되는 계좌)
 * }
 */
export function restoreBalances(snaps, ledger, { groups = ['현금성', '저축'] } = {}) {
  const obs = (snaps || []).map((s) => ({ snap: s, month: s.month, at: snapAsOf(s) })).sort((a, b) => a.at.localeCompare(b.at));
  const res = { ok: false, stop: '', from: null, to: null, ledgerFrom: null, ledgerTo: null, months: [], accounts: [], unmatched: [], checks: [], negatives: [], notes: [], gap: null, obs: obs.map((o) => ({ month: o.month, at: o.at })) };
  if (!obs.length) return { ...res, stop: '뱅샐 스냅샷이 없습니다.' };
  if (!ledger?.length) return { ...res, stop: '뱅샐 가계부 내역이 없습니다.' };
  const rows = [...ledger].sort((a, b) => a.d.localeCompare(b.d));
  res.ledgerFrom = rows[0].d.slice(0, 10); res.ledgerTo = rows.at(-1).d.slice(0, 10);
  const first = new Map(), byP = new Map();
  for (const r of rows) {
    if (!first.has(r.m)) first.set(r.m, r.d);
    const k = hxName(r.p);
    if (!byP.has(k)) byP.set(k, []);
    byP.get(k).push(r);
  }
  const obsMonths = new Set(obs.map((o) => o.month));
  const acctSets = obs.map((o) => hxAccounts(o.snap, groups));
  const recon = new Set(acctSets.flatMap((m) => [...m.keys()]).filter((k) => byP.has(k)));

  // 은행 → 투자·연금으로 옮긴 돈: 복원 대상 계좌의 이체 중 내 계좌끼리 짝지어지지 않은 것
  const tr = rows.filter((r) => r.t === '이체' && recon.has(hxName(r.p)));
  const paired = new Set(), byAmt = new Map();
  for (const r of tr) { const k = Math.round(Math.abs(r.a)); if (!byAmt.has(k)) byAmt.set(k, []); byAmt.get(k).push(r); }
  for (const r of tr) {
    if (paired.has(r) || r.a >= 0) continue;
    const u = (byAmt.get(Math.round(-r.a)) || []).find((x) => !paired.has(x) && x.a > 0 && x.p !== r.p && Math.abs(hxDay(x.d) - hxDay(r.d)) <= 1);
    if (u) { paired.add(r); paired.add(u); }
  }
  const flowRows = Object.fromEntries(HX_FLOW.map(([g]) => [g, []]));
  for (const r of tr) {
    if (paired.has(r)) continue;
    const g = r.c === '투자' ? '투자' : HX_NOT_FLOW.test(r.n) ? null : HX_FLOW.find(([, rx]) => rx.test(r.n))?.[0];
    if (g) flowRows[g].push(r);
  }

  const info = new Map();
  const ledgerFirst = rows[0].m;
  let gap = null;   // 내역이 중간에 끊긴 달(그 앞은 복원 불가)
  const notes = [];
  for (let i = obs.length - 1; i >= 0; i--) {
    const o = obs[i], accts = acctSets[i], atM = o.at.slice(0, 7);
    for (const a of accts.values()) if (!info.has(a.k)) info.set(a.k, { k: a.k, name: a.name, group: a.group, method: byP.has(a.k) ? 'ledger' : 'static', rows: byP.get(a.k)?.length || 0, amount: a.amount, dup: a.dup, merged: a.n > 1 });
    // 잔액 시점까지 내역이 이어지는지: 잔액 시점이 속한 달에 내역이 있거나, 월초(7일 이내)에 내보낸 경우
    const atOk = (first.has(atM) && first.get(atM) <= o.at) || +o.at.slice(8, 10) <= 7;
    if (!atOk) { notes.push(`${o.at.slice(0, 10)}에 내보낸 잔액과 이어지는 ${atM.replace('-', '.')} 내역이 없습니다. 그 기간이 들어 있는 뱅샐 파일을 넣어 주세요.`); continue; }
    // 검증: 바로 앞 스냅샷 시점으로 되돌린 잔액과 그 스냅샷의 실제 잔액 비교
    if (i > 0) {
      const p = obs[i - 1], pa = acctSets[i - 1];
      let chain = true;
      for (let k = hxAddM(atM, -1); k > p.at.slice(0, 7); k = hxAddM(k, -1)) if (!first.has(k)) { chain = false; break; }
      if (chain) {
        const cr = [];
        for (const a of accts.values()) {
          if (!byP.has(a.k)) continue;
          const moved = byP.get(a.k).reduce((s, r) => (r.d > p.at && r.d <= o.at ? s + r.a : s), 0);
          const actual = pa.get(a.k)?.amount ?? null;
          cr.push({ name: a.name, restored: a.amount - moved, actual, diff: a.amount - moved - (actual || 0), absent: actual == null });
        }
        cr.sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
        res.checks.push({ from: p.at, to: o.at, fromMonth: p.month, toMonth: o.month, rows: cr, abs: cr.reduce((s, x) => s + Math.abs(x.diff), 0), base: cr.reduce((s, x) => s + Math.abs(x.actual || 0), 0) });
      }
    }
    const lower = i > 0 ? obs[i - 1].month : null;
    const list = [];
    for (let m = hxAddM(atM, -1); ; m = hxAddM(m, -1)) {
      if (!first.has(m)) { if (m > ledgerFirst && (!gap || m > gap)) gap = m; break; }   // 그 달 내역이 없으면 더 앞은 계산할 수 없다(내역 시작 전의 기초 잔액 달은 싣지 않음)
      if (lower && m <= lower) break;
      if (m < o.month && !obsMonths.has(m)) list.push(m);
    }
    if (!list.length) continue;
    const after = new Map([...accts.values()].filter((a) => byP.has(a.k)).map((a) => [a.k, hxAfter(byP.get(a.k), o.at, list)]));
    const flowAfter = Object.fromEntries(Object.entries(flowRows).map(([g, fr]) => [g, hxAfter(fr, o.at, list, (r) => -r.a)]));
    for (const mm of list) {
      const bal = {};   // 내역이 있는 계좌만(내역이 없는 계좌는 스냅샷 값을 그대로 쓴다)
      for (const [k, mp] of after) bal[k] = accts.get(k).amount - mp.get(mm);
      res.months.push({ month: mm, anchor: o.month, at: o.at, bal, flowAfter: Object.fromEntries(Object.entries(flowAfter).map(([g, mp]) => [g, mp.get(mm)])) });
    }
  }
  res.months.sort((a, b) => a.month.localeCompare(b.month));
  // 달별 은행 → 투자·연금 순이체(마지막 스냅샷 시각까지)
  const lastAt = obs.at(-1).at;
  res.flowByMonth = Object.fromEntries(Object.entries(flowRows).map(([g, fr]) => { const o = {}; for (const r of fr) if (r.d <= lastAt) o[r.m] = (o[r.m] || 0) - r.a; return [g, o]; }));
  // 복원한 잔액이 음수가 되는 일반 계좌: 그 계좌에서 나간 돈의 내역이 일부 빠졌다는 신호(예: 체크카드 결제가 카드 쪽에만 기록)
  for (const a of info.values()) {
    if (a.method !== 'ledger') continue;
    let min = a.amount, minMonth = null, peak = Math.abs(a.amount);
    for (const m of res.months) if (a.k in m.bal) { const v = m.bal[a.k]; peak = Math.max(peak, Math.abs(v)); if (v < min) { min = v; minMonth = m.month; } }
    a.min = min; a.minMonth = minMonth;
    a.negative = !a.dup && a.amount >= 0 && min < -Math.max(100000, peak * 0.01);
  }
  res.negatives = [...info.values()].filter((a) => a.negative).sort((a, b) => a.min - b.min).map((a) => ({ name: a.name, min: a.min, month: a.minMonth, now: a.amount }));
  res.accounts = [...info.values()].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  // 복원에 쓰지 못한 결제수단: 카드·간편결제, 지금 뱅샐 자산 목록에 없는 계좌(해지 등), 다른 자산군 계좌
  const last = obs.at(-1).snap;
  const others = new Map((last.accounts || []).map((a) => [hxName(a.name), a]));
  for (const [k, list] of byP) {
    if (info.has(k)) continue;
    const oa = others.get(k);
    const name = list[0].p || '(결제수단 없음)';
    const kind = oa ? (oa.side === 'debt' ? '부채 계좌' : `${oa.group} 계좌`) : HX_CARD.test(name) ? '카드' : HX_PAY.test(name) ? '간편결제·포인트' : '뱅샐 자산 목록에 없음';
    res.unmatched.push({ name, kind, rows: list.length, in: list.reduce((s, r) => s + (r.a > 0 ? r.a : 0), 0), out: list.reduce((s, r) => s + (r.a < 0 ? -r.a : 0), 0) });
  }
  res.unmatched.sort((a, b) => b.in + b.out - (a.in + a.out));
  res.ok = res.months.length > 0;
  res.from = res.months[0]?.month || null; res.to = res.months.at(-1)?.month || null;
  res.gap = gap;
  res.notes = notes;
  if (gap) notes.push(`${gap.replace('-', '.')} 내역이 빠져 있어 그 앞 기간은 복원하지 못했습니다. 그 기간이 들어 있는 뱅샐 파일을 넣어 주세요.`);
  res.stop = notes[0] || '';
  return res;
}

// ───────── 부동산 이력 → 원가 기준 자산·보증금·대출 ─────────
const HX_LOAN = /(주담대|주택담보대출|담보대출|전세자금대출|전세대출|대출)\s*([\d.,]+)\s*(억|천만|만)/;
const hxUnit = { 억: 1e8, 천만: 1e7, 만: 1e4 };
/**
 * 부동산 카드(props)와 거래 이력(events)에서 기간별 보유 내역을 만든다.
 * 반환 [{ name, bsName, kind('own'|'lease'), from, to, cost, deposits[{date, amount}], loans[{from, to, amount, label, src}] }]
 */
export function estateHoldings(props = [], events = []) {
  const out = [];
  const derived = estateFromEvents(events || []);
  const leases = derived.filter((o) => o.leaseDeposit && !o.buyDate).sort((a, b) => a.leaseDate.localeCompare(b.leaseDate));
  for (const o of derived) {
    const prop = (props || []).find((p) => samePlace(p.name, o.name) || samePlace(p.bsName || '', o.name));
    const h = { name: o.name, bsName: prop?.bsName || null, deposits: [], loans: [] };
    if (o.buyDate) {
      h.kind = 'own'; h.from = o.buyDate; h.to = o.sellDate || prop?.sellDate || null; h.cost = o.buyPrice || prop?.buyPrice || null;
      for (const e of o.events) if (/전세|월세/.test(e.kind) && e.amount && e.date >= o.buyDate) h.deposits.push({ date: e.date, amount: e.amount });
      if (!h.deposits.length && prop?.tenantDeposit) h.deposits.push({ date: h.from, amount: prop.tenantDeposit });
    } else if (o.leaseDeposit) {
      const i = leases.indexOf(o);
      h.kind = 'lease'; h.from = o.leaseDate; h.to = i >= 0 && i < leases.length - 1 ? leases[i + 1].leaseDate : null; h.cost = o.leaseDeposit;
    } else continue;
    for (const e of o.events) {
      if (e.kind === '대출 실행' && e.amount) h.loans.push({ from: e.date, to: null, amount: e.amount, label: `${o.name} 대출`, src: '이력' });
      else if (e.kind === '대출 상환') {
        const l = [...h.loans].reverse().find((x) => !x.to);
        if (!l) continue;
        l.to = e.date;
        if (e.amount && e.amount < l.amount) h.loans.push({ from: e.date, to: null, amount: l.amount - e.amount, label: l.label, src: '이력' });
      } else if (e.kind !== '매도' && !/상환/.test(e.memo || '')) {
        const m = HX_LOAN.exec(e.memo || '');
        if (m) h.loans.push({ from: e.date, to: null, amount: Math.round(parseFloat(m[2].replace(/,/g, '')) * hxUnit[m[3]]), label: `${o.name} ${m[1]}`, src: '메모' });
      }
    }
    for (const l of h.loans) l.to ||= h.to;   // 팔거나 이사하면 그 대출도 끝난 것으로 본다
    out.push(h);
  }
  for (const p of props || []) {
    if (out.some((h) => samePlace(h.name, p.name) || (p.bsName && h.bsName === p.bsName))) continue;
    if (p.buyDate && p.buyPrice) out.push({ name: p.name, bsName: p.bsName || null, kind: 'own', from: p.buyDate, to: p.sellDate || null, cost: p.buyPrice, deposits: p.tenantDeposit ? [{ date: p.buyDate, amount: p.tenantDeposit }] : [], loans: [] });
  }
  return out;
}
const hxActive = (x, m) => x.from.slice(0, 7) <= m && (!x.to || x.to.slice(0, 7) > m);
const hxDeposit = (h, m) => (hxActive(h, m) ? [...h.deposits].filter((d) => d.date.slice(0, 7) <= m).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.amount || 0 : 0);

// ───────── 원가 기준 월별 자산 구성 (추정) ─────────
/**
 * 기준 스냅샷(anchor)의 항목에서 출발해 month 시점의 자산·부채를 원가 기준으로 다시 만든다.
 *  - 현금성·저축: bal(복원한 월말 잔액; 없으면 스냅샷 값 그대로)
 *  - 투자: 매입원금 기준(평가손익을 뺀 값)에서 이후 은행→증권 순이체를 뺀 값, 연금: 이후 납입을 뺀 값
 *  - 부동산: 거래 이력이 있으면 매입가·낸 보증금(그 달에 보유 중일 때만), 없으면 현재 값 그대로
 *  - 부채: 대출 신규일 이전은 0, 받은 보증금·지난 대출은 이력대로, 마이너스통장은 복원한 잔액
 * 반환 { month, est, anchor, groups, assets, debt, net, liquid, detail[{side, group, name, value, how}] }
 */
export function costBasisAt(anchor, month, { cfg = {}, bal = null, flowAfter = null, holdings = [], est = true, props = [] } = {}) {
  const estateProps = props, cfgDep = cfg.depShare;
  const base = snapshotSummary({ ...anchor, month }, cfg);
  const detail = [];
  const add = (side, group, name, value, how) => { if (Math.round(value) !== 0) detail.push({ side, group, name, value, how }); };
  const usedBal = new Set();
  let minusDebt = null;   // 마이너스통장: [부채 쪽 금액(반올림), 복원한 잔액]
  const usedH = new Set();
  const matchH = (name) => holdings.find((h) => h.bsName === name || samePlace(name, h.name));
  const gain = (anchor.holdings || []).reduce((s, h) => s + (h.value - h.principal), 0);
  let invest = 0, pension = 0;
  for (const it of base.items) {
    if (it.side !== 'asset') continue;
    const sh = (it.share ?? 100) / 100;
    if (it.group === '현금성' || it.group === '저축') {
      const k = hxName(it.name);
      const has = bal && k in bal;
      const b = has ? (usedBal.has(k) ? 0 : bal[k]) : it.amount;
      usedBal.add(k);
      const how = !bal ? '스냅샷 잔액' : has ? '뱅샐 내역 역산' : '현재 값 그대로(내역 없음)';
      if (it.excluded && /마이너스통장/.test(it.excluded)) { minusDebt = [Math.round(-it.amount), b]; if (b > 0) add('asset', it.group, it.name, b * sh, how); continue; }
      if (it.excluded) continue;
      add('asset', it.group, it.name, b * sh, how);
    } else if (it.excluded) continue;
    else if (it.group === '투자') invest += it.value;
    else if (it.group === '연금') pension += it.value;
    else if (it.group === '부동산') {
      const h = matchH(it.name);
      if (!h) { add('asset', '부동산', it.name, it.value, '현재 값 그대로(이력 없음)'); continue; }
      usedH.add(h); h.sh = sh;
      if (!hxActive(h, month)) continue;
      add('asset', '부동산', it.name, (h.cost ?? it.amount) * sh, h.cost == null ? '현재 시세(매입가 미입력)' : h.kind === 'lease' ? '낸 보증금(이력)' : '매입가(이력)');
    } else add('asset', it.group, it.name, it.value, '현재 값 그대로');
  }
  if (invest) add('asset', '투자', '주식·예수금', Math.max(0, invest - gain - (flowAfter?.투자 || 0)), flowAfter?.투자 ? '매입원금 − 이후 증권계좌 순입금(뱅샐 내역·증권사 PDF)' : '매입원금 기준(평가손익 제외)');
  if (pension) add('asset', '연금', '연금', Math.max(0, pension - (flowAfter?.연금 || 0)), flowAfter?.연금 ? '현재 값 − 이후 납입' : '현재 값 그대로');
  // 스냅샷에 없는 지난 부동산(매도한 집, 이사 전 전세)
  // 지금도 보유 중이라고 적혀 있는데 스냅샷 항목과 이름이 맞지 않는 것은 더하지 않는다(스냅샷 항목과 두 번 셀 수 있음)
  for (const h of holdings) if (!usedH.has(h) && h.to && h.cost && hxActive(h, month)) add('asset', '부동산', h.name, h.cost, h.kind === 'lease' ? '낸 보증금(이력)' : '매입가(이력)');
  // 부채
  const loans = anchor.loans || [];
  const debts = base.items.filter((it) => it.side === 'debt' && !it.excluded);
  const hLoans = holdings.flatMap((h) => h.loans);
  const covered = new Set();
  for (const it of debts) {
    if (minusDebt && Math.round(it.amount) === minusDebt[0]) { add('debt', '부채', it.name, Math.max(0, -minusDebt[1]) * ((it.share ?? 100) / 100), '뱅샐 내역 역산(마이너스통장)'); minusDebt = null; continue; }
    const ln = loans.find((l) => hxName(l.name) === hxName(it.name)) || loans.find((l) => Math.round(l.balance) === Math.round(it.amount));
    // 이력의 대출과 같은 금액이면 같은 대출로 보고 시작일을 가져온다(두 번 세지 않음)
    const hl = hLoans.find((l) => !covered.has(l) && hxActive(l, anchor.month) && Math.abs(l.amount - it.amount) <= it.amount * 0.02);
    if (hl) covered.add(hl);
    const opened = ln?.opened || hl?.from || null;
    if (opened && opened.slice(0, 7) > month) continue;
    add('debt', '부채', it.name, it.value, opened ? `현재 잔액(신규 ${opened.slice(0, 7)})` : '현재 잔액 그대로');
  }
  for (const h of holdings) {
    // 스냅샷 항목과 이름이 맞지 않는 보유 부동산은 자산을 현재 값 그대로 두므로 보증금도 최근 값 그대로 둔다
    const tied = usedH.has(h) || !!h.to;
    const dep = h.kind !== 'own' ? 0 : tied ? hxDeposit(h, month) : [...h.deposits].sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.amount || 0;
    const dsh = (() => { const p = (estateProps || []).find((x) => samePlace(x.name, h.name) || (x.bsName && x.bsName === h.bsName)); const o = p ? cfgDep?.[p.name] : null; return o != null ? o / 100 : (h.sh ?? 1); })();
    if (dep) add('debt', '부채', `${h.name} 받은 보증금`, dep * dsh, (tied ? '거래 이력' : '현재 값 그대로(이력과 이름이 맞지 않음)') + (dsh < 1 ? ` · 지분 ${Math.round(dsh * 100)}%` : ''));
    for (const l of h.loans) if (!covered.has(l) && l.to && hxActive(l, month)) add('debt', '부채', l.label, l.amount, `거래 이력(${l.src})`);   // 지금도 남은 대출은 스냅샷 부채가 기준
  }
  const groups = Object.fromEntries(BS_GROUPS.map((g) => [g, 0]));
  let debt = 0;
  for (const d of detail) { if (d.side === 'debt') debt += d.value; else groups[d.group] = (groups[d.group] || 0) + d.value; }
  const assets = Object.values(groups).reduce((s, v) => s + v, 0);
  return { month, est, anchor: anchor.month, date: null, groups, assets, debt, net: assets - debt, liquid: groups.현금성 + groups.저축, detail, items: [], invest: null };
}

/**
 * 월별 자산 흐름: 실제 스냅샷이 있는 달은 실제 값(시세 기준)과 원가 기준 값을 함께, 없는 달은 원가 기준 추정값.
 * list: [{ snap, sum }] (화면에서 쓰는 실제 스냅샷 요약), cfg: 지분·제외·직접 입력 항목(받은 보증금 제외), estate: { props, events }
 * investFlows: { 월: 증권계좌 외부 순입금 } (증권사 거래내역 PDF가 있을 때). 뱅샐 내역에서 찾은 은행→증권 이체와 달마다 견줘 큰 쪽을 쓴다
 *   (뱅샐 내역은 받는 쪽이 본인 이름으로만 적힌 이체를 놓치고, PDF는 그 증권사 것만 알기 때문)
 * 반환 { points[{ month, est, sum, cost, snap? }], restore, holdings }
 */
export function buildHistory({ list = [], ledger = [], cfg = {}, estate = {}, investFlows = null } = {}) {
  const snaps = list.map((x) => x.snap);
  const restore = restoreBalances(snaps, ledger);
  const holdings = estateHoldings(estate.props, estate.events);
  const loose = (estate.props || []).filter((p) => p.tenantDeposit && !['매도 완료', '임차 보증금', '거주 종료'].includes(p.role)
    && !holdings.some((h) => h.kind === 'own' && h.deposits.length && (samePlace(h.name, p.name) || (p.bsName && h.bsName === p.bsName))))
    .map((p) => ({ side: 'debt', name: `${p.name} 받은 보증금`, amount: p.tenantDeposit, share: depositShare(p, snaps.at(-1)?.accounts || [], cfg) }));
  cfg = { ...cfg, manual: [...(cfg.manual || []), ...loose] };
  const bySnap = new Map(snaps.map((s) => [s.month, s]));
  const points = [];
  const led = restore.flowByMonth?.투자 || {};
  const investAfter = (m) => {
    if (!investFlows) return m.flowAfter.투자;
    let sum = 0;
    for (let k = hxAddM(m.month, 1); k <= m.at.slice(0, 7); k = hxAddM(k, 1)) { const a = led[k] || 0, b = investFlows[k] || 0; sum += Math.abs(b) > Math.abs(a) ? b : a; }
    return sum;
  };
  for (const m of restore.months) {
    const a = bySnap.get(m.anchor);
    const cost = costBasisAt(a, m.month, { cfg, bal: m.bal, flowAfter: { ...m.flowAfter, 투자: investAfter(m) }, holdings, props: estate.props || [] });
    points.push({ month: m.month, est: true, sum: cost, cost, anchor: m.anchor });
  }
  for (const x of list) points.push({ month: x.sum.month, est: false, sum: x.sum, cost: costBasisAt(x.snap, x.sum.month, { cfg, holdings, est: false, props: estate.props || [] }), snap: x.snap });
  points.sort((a, b) => a.month.localeCompare(b.month));
  return { points, restore, holdings };
}

/** 계좌별 월말 잔액 표: 복원한 달은 역산 값(내역 없는 계좌는 기준 스냅샷 값), 스냅샷이 있는 달은 실제 값 */
export function accountTable(snaps, restore) {
  const by = new Map(snaps.map((s) => [s.month, hxAccounts(s, ['현금성', '저축'])]));
  const est = new Map(restore.months.map((m) => [m.month, m]));
  const months = [...new Set([...est.keys(), ...snaps.map((s) => s.month)])].sort();
  const rows = restore.accounts.map((a) => ({ ...a, values: {} }));
  for (const m of months) {
    const e = est.get(m);
    const accts = by.get(e ? e.anchor : m);
    for (const r of rows) {
      const a = accts?.get(r.k);
      r.values[m] = e && r.k in e.bal ? e.bal[r.k] : a ? a.amount : null;
    }
  }
  return { months, est: new Set(est.keys()), rows };
}
