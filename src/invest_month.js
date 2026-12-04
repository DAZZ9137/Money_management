// ───────── 투자 · 월말 평가 (월말 보유 수량 × 그 달 마지막 거래일 종가) ─────────
// 자료: 증권사 PDF(S.store.broker.rows) + ETF쇼핑 내보내기 엑셀(S.store.etf) + data/prices_monthly.json(국내 전 종목·미국 주요 종목·환율 월말 종가)
// 시세 파일은 공개 저장소에 있으므로 보유 종목만 골라 받지 않고 넓은 범위를 통째로 받는다. 수량 × 가격 계산은 이 기기 안에서만 한다.

function pricesUrls() {
  const h = location.hostname, seg = location.pathname.split('/').filter(Boolean)[0];
  const out = [];
  if (h.endsWith('github.io') && seg) out.push(`https://raw.githubusercontent.com/${h.split('.')[0]}/${seg}/main/data/prices_monthly.json`);
  out.push(new URL('./data/prices_monthly.json', location.href).href);
  return out;
}
async function loadPrices(force = false) {
  const P = (S.prices ||= { status: 'idle' });
  if (!force && (P.status === 'loading' || (P.status === 'ok' && Date.now() - P.at < 30 * 60e3))) return;
  P.status = 'loading';
  for (const u of pricesUrls()) {
    try {
      const res = await fetch(`${u}?t=${Math.floor(Date.now() / 3600e3)}`, { cache: 'no-store' });
      if (!res.ok) continue;
      const js = await res.json();
      if (!js.months || !js.kr) continue;
      const idx = {}; js.months.forEach((m, i) => { idx[m] = i; });
      const byName = {};
      for (const [c, n] of Object.entries(js.krName || {})) byName[imNorm(n)] ??= c;
      Object.assign(P, { status: 'ok', at: Date.now(), data: js, idx, byName });
      S.imCache = null;
      if (S.view === 'invest') renderApp();
      return;
    } catch { /* 다음 주소 */ }
  }
  P.status = 'error';
  if (S.view === 'invest') renderApp();
}
const imNorm = (s) => String(s || '').replace(/보통주|\s|\(.*?\)|㈜/g, '').toUpperCase();
const imPx = (P, mk, code, ym) => { const i = P.idx[ym]; if (i == null) return null; const row = mk === 'US' ? P.data.us[code] : P.data.kr[code]; return row?.[i] ?? null; };
const imFx = (P, ym) => { const i = P.idx[ym]; let v = i == null ? null : P.data.fx[i]; for (let k = i; v == null && k > 0; k--) v = P.data.fx[k - 1]; return v; };
const imMonths = (from, to) => { const a = []; for (let m = from; m <= to; m = addMonths(m, 1)) a.push(m); return a; };

// ───────── ETF쇼핑 내보내기 엑셀: 계좌마다 '<계좌> 보유' + '<계좌> 거래' 시트 ─────────
function isEtfWorkbook(sheetNames) {
  const hold = sheetNames.filter((n) => /\s보유$/.test(n)).map((n) => n.replace(/\s*보유$/, ''));
  return hold.length > 0 && hold.some((a) => sheetNames.some((n) => n.replace(/\s*거래$/, '') === a && /\s거래$/.test(n)));
}
const etfOwner = (name) => { const m = /^\s*([가-힣A-Za-z]{1,6})\s*\)/.exec(name); return m ? m[1] : '본인'; };
const etfDate = (v) => {
  if (typeof v === 'number') return excelSerialToIso(v)?.slice(0, 10) || null;
  const m = /(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/.exec(String(v || ''));
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
};
const etfCode = (v, mk) => { const s = String(v ?? '').trim(); return mk === 'US' ? s.toUpperCase() : /^\d+$/.test(s) ? s.padStart(6, '0') : s.toUpperCase(); };
const etfMk = (v) => (/미국|해외|US/i.test(String(v || '')) ? 'US' : 'KR');
/** 시트 행 → 열 이름으로 찾기(열 순서가 바뀌어도 읽힘) */
function etfTable(rows, need) {
  const hi = rows.findIndex((r) => need.every((k) => r.some((c) => String(c ?? '').includes(k))));
  if (hi < 0) return null;
  const head = rows[hi].map((c) => String(c ?? ''));
  const col = (k) => head.findIndex((h) => h.includes(k));
  return { col, rows: rows.slice(hi + 1).filter((r) => r.some((c) => c != null && c !== '')) };
}
async function readEtfShopping(buffer, sheetNames) {
  const names = [...new Set(sheetNames.filter((n) => /\s(보유|거래)$/.test(n)).map((n) => n.replace(/\s*(보유|거래)$/, '')))];
  const accts = [], warn = [];
  for (const raw of names) {
    const name = raw.replace(/\s+/g, ' ').trim();
    const acct = { id: `etf:${name}`, name, owner: etfOwner(name), trades: [], hold: [] };
    const tSheet = sheetNames.find((n) => n.replace(/\s*거래$/, '') === raw && /거래$/.test(n));
    const hSheet = sheetNames.find((n) => n.replace(/\s*보유$/, '') === raw && /보유$/.test(n));
    if (tSheet) {
      const t = etfTable((await readXlsxRows(buffer, tSheet)).rows, ['종목코드', '구분', '거래일']);
      if (t) for (const r of t.rows) {
        const mk = etfMk(r[t.col('시장')]), code = etfCode(r[t.col('종목코드')], mk), side = String(r[t.col('구분')] || '');
        const px = +r[t.col('가격')], q = +r[t.col('수량')], d = etfDate(r[t.col('거래일')]);
        if (!code || !d || !(q > 0) || !(px >= 0) || !/매수|매도/.test(side)) continue;
        acct.trades.push({ mk, code, n: String(r[t.col('종목명')] || code), side: side.includes('매수') ? 'B' : 'S', px, q, d, memo: String(r[t.col('메모')] ?? '') });
      }
    }
    if (hSheet) {
      const t = etfTable((await readXlsxRows(buffer, hSheet)).rows, ['종목코드', '수량']);
      if (t) for (const r of t.rows) {
        const mk = etfMk(r[t.col('시장')]), code = etfCode(r[t.col('종목코드')], mk), q = +r[t.col('수량')];
        if (code && q > 0) acct.hold.push({ mk, code, n: String(r[t.col('종목명')] || code), q, avg: +r[t.col('평단가')] || null });
      }
    }
    acct.trades.sort((a, b) => a.d.localeCompare(b.d) || (a.side === 'B' ? -1 : 1));
    // 거래 합산 수량과 보유 시트 수량 비교 → 빠진 거래 경고
    const q = {};
    for (const x of acct.trades) q[x.code] = (q[x.code] || 0) + (x.side === 'B' ? x.q : -x.q);
    for (const h of acct.hold) if (Math.abs((q[h.code] || 0) - h.q) > 1e-4) warn.push(`${name} · ${h.n}: 보유 ${h.q}주인데 거래 기록 합은 ${Math.round((q[h.code] || 0) * 1e4) / 1e4}주`);
    for (const [c, v] of Object.entries(q)) if (v < -1e-4) warn.push(`${name} · ${acct.trades.find((x) => x.code === c)?.n || c}: 판 수량이 산 수량보다 ${Math.round(-v * 1e4) / 1e4}주 많음(매수 기록 누락 추정)`);
    const wk = acct.trades.filter((x) => [0, 6].includes(new Date(x.d + 'T00:00:00Z').getUTCDay()));
    if (wk.length) acct.weekend = [...new Set(wk.map((x) => x.d))];
    if (acct.trades.length || acct.hold.length) accts.push(acct);
  }
  return { accts, warn };
}

// ───────── 계좌별 월말 시계열 ─────────
/** 증권사 PDF 계좌: 월말 보유(analyzeBroker) × 종가, 예수금(원화대용 이동 보정), 순입금, 실현손익 */
function pdfAcctSeries(P, rows, acct, flags) {
  const rs = rows.filter((x) => x.acct === acct);
  if (!rs.length) return null;
  const first = rs[0].d.slice(0, 7), last = rs.at(-1).d.slice(0, 7);
  const lastPx = P.data.months.at(-1);
  const months = imMonths(first, last < lastPx ? last : lastPx);
  // 병합·분할: 같은 날 같은 종목 CORP_OUT→CORP_IN 비율을 그 이전 달 수량에 적용(시세는 수정주가)
  const adj = {}, byDay = {};
  for (const x of rs) if (/^CORP_(IN|OUT)$/.test(x.t)) (byDay[`${x.d}|${imNorm(x.n).slice(0, 4)}`] ||= []).push(x);
  for (const g of Object.values(byDay)) { const o = g.find((x) => x.t === 'CORP_OUT'), i = g.find((x) => x.t === 'CORP_IN'); if (o?.q && i?.q) (adj[imNorm(i.n).slice(0, 4)] ||= []).push({ d: i.d, k: i.q / o.q }); }
  const krw = rs.filter((x) => x.bal != null && (!x.cur || x.cur === 'KRW'));
  const cashAt = (ym) => {
    const upto = krw.filter((x) => x.d.slice(0, 7) <= ym);
    if (!upto.length) return 0;
    const day = upto.filter((x) => x.d === upto.at(-1).d);
    const ns = day.filter((x) => !/지정출금/.test(x.k));
    return ns.length ? ns.at(-1).bal : day.at(-1).a; // 키움: 남은 현금을 매일 '원화대용'으로 옮겼다 되돌림
  };
  // 시작 예수금: 첫 거래 직전 잔고
  const f0 = krw[0];
  const plus = /IN|SELL|DIV|INT|SWEEP/.test(f0?.t || '') && !/지정출금/.test(f0?.k || '');
  const open = f0 ? (/해지입금/.test(f0.k) ? f0.a : Math.max(0, f0.bal - (plus ? 1 : -1) * f0.a)) : 0;
  const out = [];
  const miss = new Set(); let usSkip = 0;
  for (const ym of months) {
    const A = analyzeBroker(rs.filter((x) => x.d.slice(0, 7) <= ym), { flags });
    const a = A.accts[acct];
    if (!a) continue;
    let val = 0, cost = 0, n = 0; usSkip = 0;
    for (const p of a.positions) {
      if (!(p.qty > 0)) continue;
      if (p.cur && p.cur !== 'KRW') { usSkip++; continue; }
      n++; cost += p.cost;
      const code = p.code ? String(p.code).replace(/^A/, '') : P.byName[imNorm(p.name)];
      let q = p.qty;
      for (const e of adj[imNorm(p.name).slice(0, 4)] || []) if (e.d.slice(0, 7) > ym) q *= e.k;
      const px = code ? imPx(P, 'KR', code, ym) : null;
      if (px == null) { miss.add(p.name); val += p.cost; } else val += q * px;
    }
    const mo = a.months[ym] || {};
    out.push({ ym, n, cost, val, cash: cashAt(ym), dep: (mo.inExt || 0) + (mo.inInt || 0) - (mo.outExt || 0) - (mo.outInt || 0) + (ym === first ? open : 0), realized: mo.realized || 0, cost2: (mo.fee || 0) + (mo.tax || 0) });
  }
  return { out, miss: [...miss], usSkip };
}
/** ETF쇼핑 계좌: 거래를 이동평균으로 쌓아 월말 보유 × 종가. 미국은 달러 × 그 달 환율, 원금은 매수 달 환율 */
function etfAcctSeries(P, acct) {
  if (!acct.trades.length) return null;
  const first = acct.trades[0].d.slice(0, 7);
  const months = imMonths(first, P.data.months.at(-1));
  const pos = {}, out = [], miss = new Set();
  let i = 0;
  for (const ym of months) {
    let realized = 0;
    while (i < acct.trades.length && acct.trades[i].d.slice(0, 7) <= ym) {
      const x = acct.trades[i++], fx = x.mk === 'US' ? imFx(P, x.d.slice(0, 7)) || 0 : 1;
      const p = (pos[`${x.mk}|${x.code}`] ||= { mk: x.mk, code: x.code, n: x.n, q: 0, cost: 0 });
      if (x.side === 'B') { p.q += x.q; p.cost += x.px * x.q * fx; }
      else { const cov = Math.min(x.q, p.q), avg = p.q > 0 ? p.cost / p.q : 0; realized += (x.px * fx - avg) * cov; p.cost -= avg * cov; p.q -= cov; }
    }
    let val = 0, cost = 0, n = 0, us = 0;
    for (const p of Object.values(pos)) {
      if (p.q < 1e-6) continue;
      n++; cost += p.cost;
      const px = imPx(P, p.mk, p.code, ym), fx = p.mk === 'US' ? imFx(P, ym) : 1;
      if (px == null || fx == null) { miss.add(p.n); val += p.cost; continue; }
      val += px * p.q * fx; if (p.mk === 'US') us += px * p.q * fx;
    }
    out.push({ ym, n, cost, val, cash: null, dep: null, realized, us });
  }
  return { out, miss: [...miss], usSkip: 0 };
}
/** 로그인한 사람의 모든 계좌 월말 시계열(캐시) */
function investMonthly() {
  const P = S.prices;
  if (P?.status !== 'ok') return null;
  const st = S.store, b = st.broker, E = st.etf;
  const key = [P.at, b.rows.length, b.files.length, JSON.stringify(b.flags).length, E?.at || ''].join('|');
  if (S.imCache?.key === key) return S.imCache.v;
  const accts = [];
  for (const acct of [...new Set(b.rows.map((x) => x.acct))]) {
    const s = pdfAcctSeries(P, b.rows, acct, b.flags);
    if (s?.out.length) accts.push({ id: acct, name: `${BROKERS[acct.split(':')[0]] || acct.split(':')[0]} ${acct.split(':')[1] || ''}`.trim(), owner: '본인', src: '증권사 PDF', hasCash: true, ...s });
  }
  for (const a of E?.accts || []) {
    const s = etfAcctSeries(P, a);
    if (s?.out.length) accts.push({ id: a.id, name: a.name, owner: a.owner, src: 'ETF쇼핑', hasCash: false, ...s });
  }
  const v = { accts, owners: [...new Set(accts.map((a) => a.owner))].sort((x, y) => (x === '본인' ? -1 : y === '본인' ? 1 : x.localeCompare(y))) };
  S.imCache = { key, v };
  return v;
}
/** 고른 계좌들을 달마다 합치기. 예수금·순입금은 모든 계좌에 자료가 있을 때만 */
function imCombine(accts) {
  // 계좌마다 자료 끝 달이 다르면(예: PDF 11월까지, 다른 PDF 12월 1일까지) 모두 있는 달까지만 합친다
  const endAll = accts.reduce((m, a) => (a.out.at(-1).ym < m ? a.out.at(-1).ym : m), '9999-12');
  const months = [...new Set(accts.flatMap((a) => a.out.map((o) => o.ym)))].filter((m) => m <= endAll).sort();
  const hasCash = accts.length > 0 && accts.every((a) => a.hasCash);
  let cumDep = 0, cumReal = 0;
  return months.map((ym) => {
    const t = { ym, n: 0, cost: 0, val: 0, cash: hasCash ? 0 : null, dep: null, depM: hasCash ? 0 : null, realized: 0, us: 0, fees: 0 };
    for (const a of accts) {
      const o = a.out.find((x) => x.ym === ym);
      if (!o) continue; // 아직 시작 전인 계좌
      t.n += o.n; t.cost += o.cost; t.val += o.val; t.realized += o.realized; t.us += o.us || 0; t.fees += o.cost2 || 0;
      if (hasCash) { t.cash += o.cash; t.depM += o.dep; }
    }
    cumReal += t.realized; t.cumReal = cumReal;
    if (hasCash) { cumDep += t.depM; t.dep = cumDep; t.total = t.val + t.cash; } else t.total = t.val;
    return t;
  });
}

// ───────── 화면 ─────────
/** 막대 두 개 나란히: 왼쪽 = 넣은 돈(또는 매입원금), 오른쪽 = 예수금(아래) + 주식 평가(위) */
function pairStackChart({ labels, left, stack, height = 250, notes = [] }) {
  const narrow = window.innerWidth < 860;
  const W = narrow ? 420 : 780, H = narrow ? Math.round(height * 0.9) : height, L = narrow ? 52 : 64, R = 12, T = 14, B = 30;
  const tops = labels.map((_, i) => Math.max(left.values[i] || 0, stack.reduce((s, x) => s + (x.values[i] || 0), 0)));
  const max = Math.max(1, ...tops), step = niceStep(max), hi = Math.ceil(max / step) * step;
  const y = (v) => T + (H - T - B) * (1 - v / hi);
  const n = Math.max(1, labels.length), gw = (W - L - R) / n, bw = Math.min(30, gw * 0.34);
  let g = '';
  for (let v = 0; v <= hi + 1e-9; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" class="tick" text-anchor="end">${man(v)}</text>`;
  labels.forEach((lab, i) => {
    const cx = L + gw * i + gw / 2;
    const lv = left.values[i];
    if (lv != null) g += `<rect class="s0" x="${cx - bw - 1}" y="${y(lv)}" width="${bw}" height="${Math.max(1, y(0) - y(lv))}" rx="2" fill="${left.color}"><title>${esc(lab)} ${esc(left.name)} ${won(lv)}</title></rect>`;
    let base = 0;
    stack.forEach((s, j) => {
      const v = s.values[i];
      if (v == null || v <= 0) return;
      g += `<rect class="s${j + 1}" x="${cx + 1}" y="${y(base + v)}" width="${bw}" height="${Math.max(1, y(base) - y(base + v))}" rx="2" fill="${s.color}"><title>${esc(lab)} ${esc(s.name)} ${won(v)}</title></rect>`;
      base += v;
    });
    if (notes[i]) g += `<text x="${cx}" y="${y(0) - 6}" class="tick" text-anchor="middle">${esc(notes[i])}</text>`;
  });
  const every = Math.ceil(n / (narrow ? 6 : 12));
  labels.forEach((lab, i) => { if (i % every === 0 || i === n - 1) g += `<text x="${L + gw * i + gw / 2}" y="${H - 10}" class="tick" text-anchor="middle">${esc(lab)}</text>`; });
  const all = [left, ...stack];
  const legend = `<div class="legend combo-legend">${all.map((s, j) => `<button type="button" data-ser="${j}" title="눌러서 숨기기/보이기"><i style="background:${s.color}"></i>${esc(s.name)}</button>`).join('')}</div>`;
  return `<div class="combo">${legend}<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${g}</svg></div>`;
}
const imPct = (a, b) => (b ? (a / b - 1) * 100 : null);
function investMonthHtml() {
  const st = S.store;
  if (!st.broker.rows.length && !st.etf?.accts?.length) return '';
  loadPrices();
  const P = S.prices;
  if (P?.status !== 'ok') return `<section class="card"><h2>월말 평가 추이</h2><p class="muted">${P?.status === 'error' ? '월말 종가 파일(data/prices_monthly.json)을 받지 못했습니다. 인터넷 연결을 확인하세요. 임의 값은 표시하지 않습니다.' : '월말 종가를 불러오는 중입니다…'}</p></section>`;
  const M = investMonthly();
  if (!M?.accts.length) return '';
  const ui = (S.ui.im ||= { owner: 'all', acct: '' });
  if (ui.owner !== 'all' && !M.owners.includes(ui.owner)) ui.owner = 'all';
  const inOwner = M.accts.filter((a) => ui.owner === 'all' || a.owner === ui.owner);
  if (ui.acct && !inOwner.some((a) => a.id === ui.acct)) ui.acct = '';
  const sel = inOwner.filter((a) => !ui.acct || a.id === ui.acct);
  const rows = imCombine(sel);
  const r = periodRange('investMe', rows.map((x) => x.ym), { def: 'all' });
  if (r.empty) return '';
  if (r.unitSel === 'auto') r.unit = 'q'; // 기본 단위: 분기
  const B = bucketsOf(r.months, r.unit);
  const at = (b) => rows.find((x) => x.ym === b.months.at(-1));
  const hasCash = rows[0]?.cash != null;
  const end = rows.find((x) => x.ym === r.to) || rows.at(-1);
  const inRange = rows.filter((x) => r.set.has(x.ym));
  const lastLabel = curMonth() === end.ym ? `${ym(end.ym)}(진행 중)` : ym(end.ym);
  const ownerChips = M.owners.length > 1 ? `<div class="seg sm" id="im-owner"><button data-o="all" class="${ui.owner === 'all' ? 'on' : ''}">전체</button>${M.owners.map((o) => `<button data-o="${esc(o)}" class="${ui.owner === o ? 'on' : ''}">${esc(o)}</button>`).join('')}</div>` : '';
  const acctSel = inOwner.length > 1 ? `<select id="im-acct" aria-label="계좌"><option value="">계좌 전체 (${inOwner.length}개)</option>${inOwner.map((a) => `<option value="${esc(a.id)}" ${ui.acct === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>` : '';
  const leftName = hasCash ? '넣은 돈 (누적 순입금)' : '매입원금';
  const labels = B.map((b) => (b.months.at(-1) === curMonth() ? `${b.label}*` : b.label));
  const chart = pairStackChart({
    labels,
    left: { name: leftName, values: B.map((b) => (hasCash ? at(b)?.dep : at(b)?.cost) ?? null), color: '#9aa5b1' },
    stack: [...(hasCash ? [{ name: '예수금', values: B.map((b) => at(b)?.cash ?? null), color: '#b9d3ea' }] : []), { name: '주식 평가금액', values: B.map((b) => at(b)?.val ?? null), color: 'var(--c-accent)' }],
  });
  const retLines = [{ name: '보유 종목 수익률 (평가 ÷ 매입원금)', values: B.map((b) => { const x = at(b); return x ? imPct(x.val, x.cost) : null; }), color: 'var(--c-accent)' }];
  if (hasCash) retLines.push({ name: '계좌 수익률 ((평가+예수금) ÷ 넣은 돈)', values: B.map((b) => { const x = at(b); return x ? imPct(x.total, x.dep) : null; }), color: 'var(--c-income)', dash: true });
  const retChart = comboChart({ labels, lines: retLines, money: false, fmt: (v) => `${Math.round(v)}%`, height: 200 });
  // 연환산 수익률(XIRR): 달마다 넣은 돈을 그 달 말일에 넣은 것으로 보고, 끝 달 계좌 총액을 회수
  let irr = null;
  if (hasCash) {
    const cf = inRange.filter((x) => x.depM).map((x) => [`${x.ym}-28`, -x.depM]);
    const before = rows.filter((x) => x.ym < r.from).at(-1);
    if (before) cf.unshift([`${before.ym}-28`, -before.total]);
    cf.push([`${end.ym}-28`, end.total]);
    irr = r.months.length >= 3 ? xirr(cf) : null;
  }
  const sumReal = inRange.reduce((s, x) => s + x.realized, 0), sumFee = inRange.reduce((s, x) => s + x.fees, 0);
  const kpi = (k, v, d, cls = '') => `<div class="kpi"><div class="k-label">${k}</div><div class="k-val ${cls}">${v}</div><span class="delta">${d}</span></div>`;
  const kpis = `<section class="kpis">
    ${kpi(hasCash ? '넣은 돈' : '매입원금', `${man(hasCash ? end.dep : end.cost)}원`, hasCash ? `누적 순입금 · ${lastLabel} 기준` : '예수금·입금 자료가 없어 매입원금으로 표시')}
    ${kpi('지금 가치', `${man(end.total)}원`, hasCash ? `주식 ${man(end.val)} + 예수금 ${man(end.cash)}` : `주식 평가 · 예수금 자료 없음`)}
    ${kpi('현금 비중', hasCash ? pct((end.cash / (end.total || 1)) * 100) : '자료 없음', hasCash ? '예수금 ÷ 지금 가치' : 'ETF쇼핑 자료에는 예수금이 없습니다')}
    ${kpi(hasCash ? '계좌 수익률' : '보유 종목 수익률', sPct(hasCash ? imPct(end.total, end.dep) : imPct(end.val, end.cost)), hasCash ? `보유 종목 수익률 ${sPct(imPct(end.val, end.cost))}` : `평가손익 ${sMan(end.val - end.cost)}원`, tone(hasCash ? end.total - end.dep : end.val - end.cost))}
    ${kpi('실현손익 (기간)', `${sMan(sumReal)}원`, hasCash ? `수수료·세금 ${man(sumFee)}원 차감 후` : '매도 차익 (수수료·세금 기록 없음)', tone(sumReal))}
    ${hasCash ? kpi('연환산 수익률 (XIRR)', irr == null ? '미확보' : sPct(irr), '입금 시점을 반영한 연 수익률') : ''}
  </section>`;
  const tbl = `<details class="card"><summary>월말 숫자 표 <span class="muted small">${ym(r.from)} ~ ${ym(r.to)}</span></summary><div class="scroll"><table class="tbl num"><thead><tr><th>월말</th><th>종목</th>${hasCash ? '<th>넣은 돈</th>' : ''}<th>매입원금</th><th>주식 평가</th>${hasCash ? '<th>예수금</th><th>계좌 총액</th><th>계좌 수익률</th>' : ''}<th>보유 수익률</th><th>실현손익</th></tr></thead><tbody>
    ${inRange.slice().reverse().map((x) => `<tr><td class="nowrap">${ym(x.ym)}${x.ym === curMonth() ? '*' : ''}</td><td>${x.n}</td>${hasCash ? `<td>${man(x.dep)}</td>` : ''}<td>${man(x.cost)}</td><td>${man(x.val)}</td>${hasCash ? `<td>${man(x.cash)}</td><td>${man(x.total)}</td><td class="${tone(x.total - x.dep)}">${sPct(imPct(x.total, x.dep))}</td>` : ''}<td class="${tone(x.val - x.cost)}">${sPct(imPct(x.val, x.cost))}</td><td class="${tone(x.realized)}">${sMan(x.realized)}</td></tr>`).join('')}
    </tbody></table></div></details>`;
  const lastOf = (a) => a.out.at(-1);
  const acctTbl = `<details class="card"><summary>계좌별 현황 <span class="muted small">${inOwner.length}개 · 자료 출처와 기간</span></summary><div class="scroll"><table class="tbl num"><thead><tr><th>계좌</th><th>구분</th><th>자료</th><th>기간</th><th>매입원금</th><th>주식 평가</th><th>보유 수익률</th></tr></thead><tbody>
    ${inOwner.map((a) => { const o = lastOf(a); return `<tr><td>${esc(a.name)}</td><td>${esc(a.owner)}</td><td>${esc(a.src)}</td><td class="nowrap">${ym(a.out[0].ym)}~${ym(o.ym)}</td><td>${man(o.cost)}</td><td>${man(o.val)}</td><td class="${tone(o.val - o.cost)}">${sPct(imPct(o.val, o.cost))}</td></tr>`; }).join('')}
    </tbody></table></div>
    ${sel.some((a) => a.miss.length) ? `<p class="warn small">월말 종가를 찾지 못해 매입원금으로 대신 넣은 종목: ${esc([...new Set(sel.flatMap((a) => a.miss))].join(', '))}</p>` : ''}
    ${sel.some((a) => a.usSkip) ? '<p class="muted small">증권사 PDF의 외화 종목(미국 주식)은 종목코드가 없어 이 화면에서 뺐습니다.</p>' : ''}
    ${(st.etf?.warn || []).length && sel.some((a) => a.src === 'ETF쇼핑') ? `<p class="warn small">ETF쇼핑 자료 점검: ${st.etf.warn.map(esc).join(' / ')}</p>` : ''}</details>`;
  return `<h2 class="sec-title">월말 평가 추이 <span class="muted small">월말 보유 수량 × 그 달 마지막 거래일 종가 · 시세 ${esc(P.data.updated.slice(0, 10))} 수집</span></h2>
  <div class="row wrap mb-s">${ownerChips}${acctSel}</div>
  ${periodBar(r, { what: '월말 평가' })}
  ${kpis}
  <section class="card"><h2>넣은 돈과 지금 가치 <span class="muted small">${hasCash ? '왼쪽 막대 = 넣은 돈 · 오른쪽 막대 = 예수금(아래) + 주식 평가(위)' : '왼쪽 = 매입원금 · 오른쪽 = 주식 평가 (예수금·입금 자료 없음)'}</span></h2>
    ${chart}
    <p class="muted small">각 막대는 묶음(${r.unit === 'q' ? '분기' : r.unit === 'y' ? '연' : '월'})의 마지막 달 말일 기준입니다. *는 진행 중인 달(최근 수집일 종가).</p></section>
  <section class="card"><h2>수익률</h2>${retChart}
    <p class="muted small">보유 종목 수익률은 지금 들고 있는 주식만, 계좌 수익률은 예수금과 이미 판 종목의 손익까지 포함합니다.</p></section>
  ${tbl}${acctTbl}`;
}
function bindInvestMonth() {
  const o = $('#im-owner');
  if (o) o.onclick = (e) => { const b = e.target.closest('[data-o]'); if (b) { S.ui.im.owner = b.dataset.o; S.ui.im.acct = ''; renderApp(); } };
  const a = $('#im-acct');
  if (a) a.onchange = () => { S.ui.im.acct = a.value; renderApp(); };
}
