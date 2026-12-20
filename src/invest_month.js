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
/** 증권사 PDF 외화 종목 → 시세 파일의 미국 티커. 메리츠는 'TSLA.OQ'·'VIG.AX' 꼴 코드(거래소 접미사)를 주고, 코드가 없으면 ETF쇼핑 거래의 종목명으로 찾는다 */
function imUsTicker(P, code, name) {
  const us = P.data.us || {}, c = [];
  if (code) { const base = String(code).trim().toUpperCase().replace(/\.[A-Z]{1,3}$/, ''); c.push(base, base.replace(/[_.]/g, '-')); }
  const byN = P.usByName?.[imNorm(name)]; if (byN) c.push(String(byN).toUpperCase());
  return c.find((t) => us[t]) || null;
}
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
  const f0 = krw[0];
  const plus = /IN|SELL|DIV|INT|SWEEP/.test(f0?.t || '') && !/지정출금/.test(f0?.k || '');
  const open = f0 ? (/해지입금/.test(f0.k) ? f0.a : Math.max(0, f0.bal - (plus ? 1 : -1) * f0.a)) : 0;
  const out = [], miss = new Set();
  let usSkip = 0;
  for (const ym of months) {
    const A = analyzeBroker(rs.filter((x) => x.d.slice(0, 7) <= ym), { flags });
    const a = A.accts[acct];
    if (!a) continue;
    let val = 0, cost = 0, n = 0; usSkip = 0;
    const hold = [];
    for (const p of a.positions) {
      if (!(p.qty > 0)) continue;
      if (p.cur && p.cur !== 'KRW') {
        // 외화 종목: 달러만 환산한다. 시세 파일에 티커가 있으면 종가 × 환율, 없으면 산 외화금액 × 환율(원가 평가)
        const fx = p.cur === 'USD' ? imFx(P, ym) || P.data.fx.find((x) => x) : null; // 시세 파일 이전 달은 가장 이른 환율로 어림
        if (!fx) { usSkip++; continue; }
        const tk = imUsTicker(P, p.code, p.name);
        const pxU = tk ? imPx(P, 'US', tk, ym) : null;
        const costK = p.cost * fx, v = pxU == null ? costK : pxU * p.qty * fx;
        if (pxU == null) miss.add(p.name);
        n++; cost += costK; val += v;
        hold.push({ mk: 'US', code: tk || null, name: p.name, q: p.qty, cost: costK, px: pxU, val: v });
        continue;
      }
      n++; cost += p.cost;
      const code = p.code ? String(p.code).replace(/^A/, '') : P.byName[imNorm(p.name)];
      let q = p.qty;
      for (const e of adj[imNorm(p.name).slice(0, 4)] || []) if (e.d.slice(0, 7) > ym) q *= e.k;
      const px = code ? imPx(P, 'KR', code, ym) : null;
      const v = px == null ? p.cost : q * px;
      if (px == null) miss.add(p.name);
      val += v;
      hold.push({ mk: 'KR', code: code || null, name: P.data.krName?.[code] || p.name, q: p.qty, cost: p.cost, px: px == null ? null : (px * q) / p.qty, val: v });
    }
    const mo = a.months[ym] || {};
    out.push({ ym, n, cost, val, cash: cashAt(ym), dep: (mo.inExt || 0) + (mo.inInt || 0) - (mo.outExt || 0) - (mo.outInt || 0) + (ym === first ? open : 0), realized: mo.realized || 0, fees: (mo.fee || 0) + (mo.tax || 0), div: (mo.div || 0) - (mo.wht || 0), buy: mo.buy || 0, sell: mo.sell || 0, hold });
  }
  // 매도 기록(매매 이력용): 같은 계산(analyzeBroker)에서 매도마다 남긴 흔적
  const trace = [];
  analyzeBroker(rs, { flags, trace });
  const sells = trace.filter((t) => t.cur === 'KRW').map((t) => ({ ...t, mk: 'KR', code: t.code ? String(t.code).replace(/^A/, '') : P.byName[imNorm(t.name)] || null, pxN: t.proceeds / t.q }));
  return { out, miss: [...miss], usSkip, sells };
}
/** ETF쇼핑 계좌: 거래를 이동평균으로 쌓아 월말 보유 × 종가. 미국은 달러 × 그 달 환율, 원금은 매수 달 환율 */
function etfAcctSeries(P, acct) {
  if (!acct.trades.length) return null;
  const first = acct.trades[0].d.slice(0, 7);
  const months = imMonths(first, P.data.months.at(-1));
  const pos = {}, out = [], miss = new Set(), sells = [];
  let i = 0;
  for (const ym of months) {
    let realized = 0, buy = 0, sell = 0;
    while (i < acct.trades.length && acct.trades[i].d.slice(0, 7) <= ym) {
      const x = acct.trades[i++], fx = x.mk === 'US' ? imFx(P, x.d.slice(0, 7)) || 0 : 1;
      const p = (pos[`${x.mk}|${x.code}`] ||= { mk: x.mk, code: x.code, n: x.n, q: 0, cost: 0, openD: null });
      if (x.side === 'B') { if (!(p.q > 1e-9)) p.openD = x.d; p.q += x.q; p.cost += x.px * x.q * fx; buy += x.px * x.q * fx; }
      else {
        const cov = Math.min(x.q, p.q), avg = p.q > 0 ? p.cost / p.q : 0, r = (x.px * fx - avg) * cov;
        realized += r; sell += x.px * x.q * fx; p.cost -= avg * cov; p.q -= cov;
        if (p.q < 1e-9) { p.q = 0; p.cost = 0; }
        if (cov > 0) sells.push({ acct: acct.id, d: x.d, name: x.n, code: x.code, mk: x.mk, q: cov, proceeds: x.px * cov * fx, avg, realized: r, left: p.q, openD: p.openD, pxN: x.px });
      }
    }
    let val = 0, cost = 0, n = 0, us = 0;
    const hold = [];
    for (const p of Object.values(pos)) {
      if (p.q < 1e-6) continue;
      n++; cost += p.cost;
      const px = imPx(P, p.mk, p.code, ym), fx = p.mk === 'US' ? imFx(P, ym) : 1;
      const v = px == null || fx == null ? p.cost : px * p.q * fx;
      if (px == null || fx == null) miss.add(p.n);
      val += v; if (p.mk === 'US') us += v;
      hold.push({ mk: p.mk, code: p.code, name: p.n, q: p.q, cost: p.cost, px, val: v });
    }
    out.push({ ym, n, cost, val, cash: null, dep: null, realized, fees: 0, div: null, buy, sell, us, hold });
  }
  return { out, miss: [...miss], usSkip: 0, sells };
}
/** 로그인한 사람의 모든 계좌 월말 시계열(캐시) */
function investMonthly() {
  const P = S.prices;
  if (P?.status !== 'ok') return null;
  const st = S.store, b = st.broker, E = st.etf;
  const key = [P.at, b.rows.length, b.files.length, JSON.stringify(b.flags).length, E?.at || ''].join('|');
  if (S.imCache?.key === key) return S.imCache.v;
  P.usByName = {};
  for (const a of E?.accts || []) for (const t of a.trades || []) if (t.mk === 'US' && t.code && t.n) P.usByName[imNorm(t.n)] ??= t.code;
  const accts = [];
  for (const acct of [...new Set(b.rows.map((x) => x.acct))]) {
    const s = pdfAcctSeries(P, b.rows, acct, b.flags);
    if (s?.out.length) accts.push({ id: acct, name: `${BROKERS[acct.split(':')[0]] || acct.split(':')[0]} ${acct.split(':')[1] || ''}`.trim(), owner: '본인', src: '증권사 PDF', hasCash: true, ...s });
  }
  for (const a of E?.accts || []) {
    const s = etfAcctSeries(P, a);
    if (s?.out.length) accts.push({ id: a.id, name: a.name, owner: a.owner, src: 'ETF쇼핑', hasCash: false, ...s });
  }
  for (const a of accts) {
    for (const t of a.sells) { t.acctName = a.name; t.owner = a.owner; }
    // 투자원금: 입출금 기록이 있으면 누적 순입금, 없으면 누적 순매수(매수 − 매도). 가치: 평가금액 + 예수금(있을 때)
    let c = 0;
    for (const o of a.out) { c += a.hasCash ? o.dep : o.buy - o.sell; o.prin = c; o.tot = o.val + (a.hasCash ? o.cash : 0); }
    a.type = /연금|IRP|퇴직/i.test(a.name) ? '연금' : /ISA/i.test(a.name) ? 'ISA' : '일반';
  }
  const v = { accts, owners: [...new Set(accts.map((a) => a.owner))].sort((x, y) => (x === '본인' ? -1 : y === '본인' ? 1 : x.localeCompare(y))) };
  S.imCache = { key, v };
  return v;
}
/** 고른 계좌들을 달마다 합치기. 예수금·투자원금은 모든 계좌에 자료가 있을 때만 */
function imCombine(accts) {
  if (!accts.length) return [];
  const endAll = accts.reduce((m, a) => (a.out.at(-1).ym < m ? a.out.at(-1).ym : m), '9999-12');
  const months = [...new Set(accts.flatMap((a) => a.out.map((o) => o.ym)))].filter((m) => m <= endAll).sort();
  const hasCash = accts.every((a) => a.hasCash);
  let cumDep = 0, cumReal = 0, cumFlow = 0;
  return months.map((ym) => {
    const t = { ym, n: 0, cost: 0, val: 0, cash: hasCash ? 0 : null, dep: null, depM: hasCash ? 0 : null, realized: 0, fees: 0, div: 0, divKnown: true, buy: 0, sell: 0, hold: [] };
    for (const a of accts) {
      const o = a.out.find((x) => x.ym === ym);
      if (!o) continue; // 아직 시작 전인 계좌
      t.n += o.n; t.cost += o.cost; t.val += o.val; t.realized += o.realized; t.fees += o.fees || 0; t.buy += o.buy || 0; t.sell += o.sell || 0;
      if (o.div == null) t.divKnown = false; else t.div += o.div;
      if (hasCash) { t.cash += o.cash; t.depM += o.dep; }
      for (const h of o.hold) t.hold.push({ ...h, acct: a.name, owner: a.owner });
    }
    cumReal += t.realized; t.cumReal = cumReal;
    // 흐름: 예수금 자료가 있으면 순입금, 없으면 순매수(매수 − 매도). 비교 대상 가치도 그에 맞춰 계좌 총액 / 주식 평가
    t.flow = hasCash ? t.depM : t.buy - t.sell;
    cumFlow += t.flow; t.principal = cumFlow;
    if (hasCash) { cumDep += t.depM; t.dep = cumDep; t.total = t.val + t.cash; } else t.total = t.val;
    return t;
  });
}

// ───────── 공통 표시 도구 ─────────
const IM_UP = '#d63939', IM_DN = '#1c6fd1';
const KR_PAL = ['#1b4f78', '#22639a', '#2c7ab8', '#4592cc', '#64a8da', '#86bde4', '#a9d1ee', '#c9e3f6', '#3a6f95', '#5b8fb5', '#9cb9d1'];
const US_PAL = ['#e8553a', '#f06b4f', '#f38265', '#f5987e', '#f7ae98', '#f9c4b3', '#c9432a', '#db6a52', '#eb8f7b', '#f3b3a5', '#fbd7cd'];
/** 그래프 안 짧은 금액 */
const sm = (v) => { if (v == null || !isFinite(v)) return ''; const a = Math.abs(v), s = v < 0 ? '−' : ''; return a >= 1e8 ? `${s}${(a / 1e8).toFixed(a >= 1e9 ? 1 : 2)}억` : a >= 1e4 ? `${s}${Math.round(a / 1e4).toLocaleString()}만` : `${s}${Math.round(a).toLocaleString()}`; };
const pctS = (v) => (v == null || !isFinite(v) ? '' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`);
const usd = (v, d = 2) => (v == null ? '-' : `$${v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`);
const imPct = (a, b) => (b ? (a / b - 1) * 100 : null);
const upDn = (v) => (v > 0 ? IM_UP : v < 0 ? IM_DN : '#8a94a0');
/** 항목 설명 버튼(ⓘ) → 팝업 */
const hb = (k) => `<button type="button" class="hb" data-detail="help|${esc(k)}" aria-label="${esc(k)} 설명">ⓘ</button>`;
const HELP = {
  투자원금: '계좌에 넣은 돈에서 뺀 돈을 뺀 <b>누적 순입금</b>입니다. 다른 본인 계좌에서 옮겨온 돈도 이 계좌 입장에서는 넣은 돈으로 셉니다. 증권사 PDF처럼 입출금 기록이 있는 자료에서만 나옵니다.',
  매입원금: '그달 말일에 <b>아직 들고 있는 종목</b>을 사는 데 들어간 돈입니다(남은 수량 × 평균단가). 이미 판 종목은 빠지고, 일부 판 종목은 남은 수량만큼만 남습니다. 예수금은 포함하지 않습니다.',
  평가금액: '말일 보유 수량 × 그달 마지막 거래일 종가입니다. 미국 종목은 달러 종가 × 그달 말 환율로 원화로 바꿉니다. 진행 중인 달은 가장 최근 수집일 종가를 씁니다.',
  예수금: '증권 계좌에 주식을 사지 않고 남아 있는 현금입니다. 키움처럼 남은 현금을 매일 내부 계정(원화대용)으로 옮기는 경우도 원래 예수금으로 되돌려 계산합니다.',
  '지금 가치': '평가금액 + 예수금입니다. 예수금 자료가 없는 계좌(ETF쇼핑)는 평가금액만 셉니다.',
  '현금 비중': '예수금 ÷ 지금 가치입니다. 언제든 살 수 있는 현금이 얼마나 남아 있는지 보여 줍니다.',
  '계좌 수익률': '(평가금액 + 예수금) ÷ 투자원금 − 1입니다. 이미 판 종목의 손익과 남은 현금까지 모두 들어간, 계좌 전체의 성적입니다.',
  '보유 종목 수익률': '평가금액 ÷ 매입원금 − 1입니다. 지금 들고 있는 종목만의 성적이며 이미 판 종목의 손익은 들어가지 않습니다.',
  실현손익: '판 종목에서 확정된 손익입니다. (판 금액 − 평균단가 × 판 수량). 증권사 PDF 자료는 수수료·세금을 뺀 금액입니다.',
  'XIRR': '돈을 넣은 시점과 금액을 반영한 <b>연 환산 수익률</b>입니다. 달마다 넣은 돈은 그달 말에 넣은 것으로 보고 계산합니다. 기간이 짧으면 크게 출렁입니다.',
  히트맵: '칸의 크기는 비중(평가금액), 색은 수익률입니다. 빨강은 오른 종목, 파랑은 내린 종목이고 색이 진할수록 많이 움직였습니다.',
  '지수 비교': '같은 날 같은 금액을 KOSPI 또는 S&P500에 넣었다면 지금 얼마일지 계산한 값입니다. 달마다 넣은 돈(또는 순매수액)을 그달 말 지수로 산 것으로 봅니다. S&P500은 환율을 반영한 원화 기준입니다.',
  '월별 손익': '그달 동안 투자로 늘거나 줄어든 돈입니다. (이번 달 말 가치 − 지난달 말 가치 − 이번 달 넣은 돈). 넣은 돈 때문에 늘어난 부분은 빼고 봅니다.',
  집중도: '비중이 가장 큰 3개 종목이 전체 평가금액에서 차지하는 비율입니다. 높을수록 몇 종목의 등락에 크게 흔들립니다.',
  '통화 노출': '원화 자산(국내 주식 + 예수금)과 달러 자산(미국 주식)의 비율입니다. 달러 비중만큼 환율 변화의 영향을 받습니다.',
  '자산 유형': '국내 주식 / 국내 ETF / 미국 주식 / 미국 ETF로 나눈 비중입니다. ETF 여부는 시세 파일의 ETF 목록으로 구분합니다.',
  승률: '매도 기록 중 이익을 낸 매도의 비율입니다. 같은 날 같은 종목을 여러 번 판 것은 한 번으로 셉니다.',
  '평균 보유기간': '종목을 처음 산 날(수량이 0에서 늘어난 날)부터 판 날까지의 평균 일수입니다.',
  '매도 차익': '판 금액 − 판 수량 × 평균단가입니다. 증권사 PDF는 수수료·세금을 뺀 금액입니다.',
  '매매 수익률': '매도 차익 ÷ 판 수량의 매입원금입니다.',
  '안 팔았다면': '판 수량을 지금까지 갖고 있었다면 얼마나 더 벌었을지(또는 덜 잃었을지)입니다. (최근 종가 × 판 수량 − 판 금액). 양수면 판 뒤 더 올랐다는 뜻입니다.',
  '잘 팔았나': '판 뒤 가격이 판 가격보다 내려갔으면 O(잘 팔았음), 올라갔으면 X입니다. 최근 수집일 종가 기준입니다.',
  '보유 기간': '그 종목을 처음 산 날부터 판 날까지입니다. 중간에 다 팔았다가 다시 사면 다시 산 날부터 셉니다.',
  배당: '증권사 PDF에 찍힌 배당금(원천징수 후)입니다. ETF쇼핑 자료는 배당 내보내기를 지원하지 않아 들어가지 않습니다.',
};
DETAIL.help = (k) => (HELP[k] ? { title: k.replace(/ \(.*\)$/, ''), html: `<div class="why-body"><p>${HELP[k]}</p></div>` } : null);

/** 막대 두 개 나란히: 왼쪽 = 투자원금(또는 매입원금), 오른쪽 = 예수금(아래) + 평가금액(위). 막대 위에 금액 */
function pairStackChart({ labels, left, stack, height = 260 }) {
  const narrow = window.innerWidth < 860;
  const W = narrow ? 420 : 780, H = narrow ? Math.round(height * 0.95) : height, L = narrow ? 48 : 60, R = 12, T = 22, B = 30;
  const tops = labels.map((_, i) => Math.max(left.values[i] || 0, stack.reduce((s, x) => s + (x.values[i] || 0), 0)));
  const max = Math.max(1, ...tops), step = niceStep(max), hi = Math.ceil(max / step) * step;
  const y = (v) => T + (H - T - B) * (1 - v / hi);
  const n = Math.max(1, labels.length), gw = (W - L - R) / n, bw = Math.min(34, gw * 0.34);
  const fs = narrow || n > 8 ? 9 : 10;
  let g = '';
  for (let v = 0; v <= hi + 1e-9; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" class="tick" text-anchor="end">${sm(v)}</text>`;
  labels.forEach((lab, i) => {
    const cx = L + gw * i + gw / 2;
    const lv = left.values[i];
    if (lv != null) g += `<rect class="s0" x="${cx - bw - 3}" y="${y(lv)}" width="${bw}" height="${Math.max(1, y(0) - y(lv))}" rx="2" fill="${left.color}"><title>${esc(lab)} ${esc(left.name)} ${won(lv)}</title></rect><text class="s0 vlab" x="${cx - bw / 2 - 3}" y="${y(lv) - 4}" text-anchor="middle" font-size="${fs}">${n > 8 && i !== n - 1 ? '' : sm(lv)}</text>`;
    let base = 0;
    stack.forEach((s, j) => {
      const v = s.values[i];
      if (v == null || v <= 0) return;
      g += `<rect class="s${j + 1}" x="${cx + 3}" y="${y(base + v)}" width="${bw}" height="${Math.max(1, y(base) - y(base + v))}" rx="2" fill="${s.color}"><title>${esc(lab)} ${esc(s.name)} ${won(v)}</title></rect>`;
      base += v;
    });
    if (base) g += `<text class="vlab" x="${cx + 3 + bw / 2}" y="${y(base) - 4}" text-anchor="middle" font-size="${fs}" font-weight="600">${sm(base)}</text>`;
  });
  const every = Math.ceil(n / (narrow ? 6 : 12));
  labels.forEach((lab, i) => { if (i % every === 0 || i === n - 1) g += `<text x="${L + gw * i + gw / 2}" y="${H - 10}" class="tick" text-anchor="middle">${esc(lab)}</text>`; });
  const legend = `<div class="legend combo-legend">${[left, ...stack].map((s, j) => `<button type="button" data-ser="${j}" title="눌러서 숨기기/보이기"><i style="background:${s.color}"></i>${esc(s.name)}</button>`).join('')}</div>`;
  return `<div class="combo">${legend}<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${g}</svg></div>`;
}
/** 선 그래프(값 표시). 점이 많으면 몇 개 건너 표시하고 마지막 값은 항상 표시 */
function lineChartV({ labels, lines, fmt = sm, height = 240, zero = true }) {
  const narrow = window.innerWidth < 860;
  const W = narrow ? 420 : 780, H = narrow ? Math.round(height * 0.95) : height, L = narrow ? 48 : 60, R = narrow ? 40 : 56, T = 18, B = 30;
  const all = lines.flatMap((l) => l.values).filter((v) => v != null && isFinite(v));
  let lo = Math.min(...all, zero ? 0 : Infinity), hi = Math.max(...all, zero ? 0 : -Infinity);
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  if (hi === lo) hi = lo + 1;
  const step = niceStep(hi - lo); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const n = Math.max(1, labels.length), gw = (W - L - R) / n, cx = (i) => L + gw * i + gw / 2;
  const fs = narrow ? 9 : 10, skip = Math.ceil(n / (narrow ? 5 : 9));
  let g = '';
  for (let v = lo; v <= hi + 1e-9; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" class="tick" text-anchor="end">${fmt(v)}</text>`;
  if (lo < 0) g += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)" stroke-width="1.4"/>`;
  // 마지막 값 라벨끼리 겹치지 않게 세로 위치를 벌린다
  const ends = lines.map((s, j) => { const i = s.values.reduce((m, v, k) => (v != null && isFinite(v) ? k : m), -1); return i < 0 ? null : { j, y: y(s.values[i]) }; }).filter(Boolean).sort((a, b) => a.y - b.y);
  const endY = {}; let prevY = -1e9; for (const e of ends) { const yy = Math.max(e.y + 4, prevY + fs + 3); endY[e.j] = yy; prevY = yy; }
  lines.forEach((s, j) => {
    const pts = s.values.map((v, i) => (v == null || !isFinite(v) ? null : [cx(i), y(v), v]));
    const d = pts.reduce((acc, p, i) => (p ? acc + `${acc && pts[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}` : acc), '');
    g += `<path class="s${j}" d="${d}" fill="none" stroke="${s.color}" stroke-width="2.2" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
    const lastI = pts.reduce((m, p, i) => (p ? i : m), -1);
    pts.forEach((p, i) => {
      if (!p) return;
      g += `<circle class="s${j}" cx="${p[0]}" cy="${p[1]}" r="${n > 24 ? 2 : 3}" fill="${s.color}"><title>${esc(labels[i])} ${esc(s.name)} ${fmt(p[2])}</title></circle>`;
      if (i === lastI) g += `<text class="s${j} vlab" x="${p[0]}" y="${endY[j]}" dx="6" font-size="${fs}" fill="${s.color}" font-weight="700">${fmt(p[2])}</text>`;
      else if (!s.noLabels && (n - 1 - i) % skip === 0) g += `<text class="s${j} vlab" x="${p[0]}" y="${p[1] - 7}" text-anchor="middle" font-size="${fs}" fill="${s.color}" font-weight="600">${fmt(p[2])}</text>`;
    });
  });
  const every = Math.ceil(n / (narrow ? 6 : 12));
  labels.forEach((lab, i) => { if (i % every === 0 || i === n - 1) g += `<text x="${cx(i)}" y="${H - 10}" class="tick" text-anchor="middle">${esc(lab)}</text>`; });
  const legend = `<div class="legend combo-legend">${lines.map((s, j) => `<button type="button" data-ser="${j}" title="눌러서 숨기기/보이기"><i class="ln${s.dash ? ' dash' : ''}" style="background:${s.color}"></i>${esc(s.name)}</button>`).join('')}</div>`;
  return `<div class="combo">${legend}<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${g}</svg></div>`;
}
/** 막대(양수 빨강·음수 파랑, 값 표시) + 선택: 누적 선(같은 축) */
function signBarChart({ labels, bars, line = null, fmt = sm, height = 240 }) {
  const narrow = window.innerWidth < 860;
  const W = narrow ? 420 : 780, H = narrow ? Math.round(height * 0.95) : height, L = narrow ? 48 : 60, R = 14, T = 18, B = 30;
  const all = [...bars.flatMap((b) => b.values), ...(line ? line.values : [])].filter((v) => v != null && isFinite(v));
  let lo = Math.min(0, ...all), hi = Math.max(0, ...all);
  if (hi === lo) hi = lo + 1;
  const step = niceStep(hi - lo); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const n = Math.max(1, labels.length), gw = (W - L - R) / n, cx = (i) => L + gw * i + gw / 2;
  const bw = Math.min(30, (gw * 0.7) / bars.length), fs = narrow || n > 10 ? 9 : 10;
  let g = '';
  for (let v = lo; v <= hi + 1e-9; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" class="tick" text-anchor="end">${fmt(v)}</text>`;
  g += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)" stroke-width="1.4"/>`;
  bars.forEach((s, j) => s.values.forEach((v, i) => {
    if (v == null) return;
    const x = cx(i) - (bw * bars.length) / 2 + j * bw, col = s.color || upDn(v);
    g += `<rect class="s${j}" x="${x + 1}" y="${Math.min(y(v), y(0))}" width="${Math.max(1, bw - 2)}" height="${Math.max(1, Math.abs(y(v) - y(0)))}" rx="2" fill="${col}"><title>${esc(labels[i])} ${esc(s.name)} ${fmt(v)}</title></rect>`;
    if (v) g += `<text class="s${j} vlab" x="${x + bw / 2}" y="${v >= 0 ? y(v) - 4 : y(v) + fs + 2}" text-anchor="middle" font-size="${fs}" fill="${col}">${fmt(v)}</text>`;
  }));
  if (line) {
    const j = bars.length;
    const pts = line.values.map((v, i) => (v == null ? null : [cx(i), y(v), v]));
    const d = pts.reduce((acc, p, i) => (p ? acc + `${acc && pts[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}` : acc), '');
    g += `<path class="s${j}" d="${d}" fill="none" stroke="${line.color}" stroke-width="2" stroke-dasharray="5 4"/>`;
    const lastI = pts.reduce((m, p, i) => (p ? i : m), -1);
    if (lastI >= 0) g += `<circle class="s${j}" cx="${pts[lastI][0]}" cy="${pts[lastI][1]}" r="3" fill="${line.color}"/><text class="s${j} vlab" x="${pts[lastI][0] - 4}" y="${pts[lastI][1] - 7}" text-anchor="end" font-size="${fs}" fill="${line.color}" font-weight="600">${esc(line.name)} ${fmt(pts[lastI][2])}</text>`;
  }
  const every = Math.ceil(n / (narrow ? 6 : 12));
  labels.forEach((lab, i) => { if (i % every === 0 || i === n - 1) g += `<text x="${cx(i)}" y="${H - 10}" class="tick" text-anchor="middle">${esc(lab)}</text>`; });
  const items = [...bars.map((s) => ({ ...s, ln: false })), ...(line ? [{ ...line, ln: true }] : [])];
  const legend = `<div class="legend combo-legend">${items.map((s, j) => `<button type="button" data-ser="${j}"><i class="${s.ln ? 'ln dash' : ''}" style="background:${s.color || `linear-gradient(90deg,${IM_UP} 50%,${IM_DN} 50%)`}"></i>${esc(s.name)}</button>`).join('')}</div>`;
  return `<div class="combo">${legend}<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${g}</svg></div>`;
}
/** 트리맵(정사각형에 가깝게 나누기). items: {name, value, ret, sub} → % 위치의 칸 */
function squarify(items, x, y, w, h) {
  const out = [];
  let rest = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = rest.reduce((s, i) => s + i.value, 0) || 1;
  const scale = (w * h) / total;
  const worst = (row, side) => { const s = row.reduce((a, r) => a + r.value * scale, 0); const mx = Math.max(...row.map((r) => r.value * scale)), mn = Math.min(...row.map((r) => r.value * scale)); return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
  while (rest.length) {
    const side = Math.min(w, h);
    let row = [rest[0]], i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) { row.push(rest[i]); i++; }
    rest = rest.slice(i);
    const sum = row.reduce((a, r) => a + r.value * scale, 0);
    if (w >= h) { const cw = sum / h; let cy = y; for (const r of row) { const ch = (r.value * scale) / cw; out.push({ ...r, x, y: cy, w: cw, h: ch }); cy += ch; } x += cw; w -= cw; }
    else { const ch = sum / w; let cx = x; for (const r of row) { const cw2 = (r.value * scale) / ch; out.push({ ...r, x: cx, y, w: cw2, h: ch }); cx += cw2; } y += ch; h -= ch; }
  }
  return out;
}
const heatColor = (r) => { if (r == null) return '#8a94a0'; const k = Math.min(1, Math.abs(r) / 30); const c = r >= 0 ? [214, 57, 57] : [28, 111, 209]; const base = [196, 201, 208]; const m = (a, b) => Math.round(a + (b - a) * (0.35 + 0.65 * k)); return `rgb(${m(base[0], c[0])},${m(base[1], c[1])},${m(base[2], c[2])})`; };
function treemapHtml(groups) {
  const tot = groups.reduce((s, g) => s + g.items.reduce((a, i) => a + i.value, 0), 0) || 1;
  let x = 0, cells = '';
  for (const g of groups) {
    const gv = g.items.reduce((a, i) => a + i.value, 0);
    if (!gv) continue;
    const gw = (gv / tot) * 100;
    cells += `<div class="tm-group" style="left:${x}%;width:${gw}%"><span class="tm-gl">${esc(g.name)} ${pct((gv / tot) * 100)}</span></div>`;
    for (const c of squarify(g.items, x, 0, gw, 100)) {
      const hp = c.h * 3.6, wp = c.w * 9.6, maxCh = Math.floor(wp / 11); // 높이 360px, 폭 약 960px 기준
      const nm = c.name.length > maxCh ? `${c.name.slice(0, Math.max(1, maxCh - 1))}…` : c.name;
      cells += `<div class="tm-cell" style="left:${c.x}%;top:${c.y}%;width:${c.w}%;height:${c.h}%;background:${heatColor(c.ret)}" title="${esc(c.name)} · 비중 ${pct((c.value / tot) * 100)} · ${pctS(c.ret)} · ${won(c.value)}">${hp > 15 && maxCh >= 2 ? `<b class="${hp > 40 && wp > 90 ? '' : 'sm'}">${esc(nm)}</b>${hp > 30 ? `<span>${pctS(c.ret)}</span>` : ''}` : ''}</div>`;
    }
    x += gw;
  }
  const legend = [-30, -20, -10, -1, 1, 10, 20, 30].map((r) => `<span><i style="background:${heatColor(r)}"></i>${r > 0 ? '+' : ''}${r}%</span>`).join('');
  return `<div class="treemap">${cells}</div><div class="legend tm-legend">${legend}</div>`;
}
const barRows = (rows) => `<div class="rbars">${rows.map((r) => `<div class="rb-row"><span class="rb-n">${r.dot ? `<i style="background:${r.dot}"></i>` : ''}${esc(r.name)}</span><span class="rb-t"><span style="width:${Math.max(0, Math.min(100, r.pct))}%;background:${r.color || 'var(--c-accent)'}"></span></span><b class="rb-v">${pct(r.pct)}</b>${r.sub ? `<span class="rb-s muted">${r.sub}</span>` : ''}</div>`).join('')}</div>`;

// ───────── 고르기(사람·계좌) 공통 ─────────
function imSelection() {
  const st = S.store;
  if (!st.broker.rows.length && !st.etf?.accts?.length) return { none: true };
  loadPrices();
  const P = S.prices;
  if (P?.status !== 'ok') return { wait: true, P };
  const M = investMonthly();
  if (!M?.accts.length) return { none: true };
  const ui = (S.ui.im ||= { owner: 'all', acct: '', mk: 'all' });
  if (ui.owner !== 'all' && !M.owners.includes(ui.owner)) ui.owner = 'all';
  const inOwner = M.accts.filter((a) => ui.owner === 'all' || a.owner === ui.owner);
  if (ui.acct && !inOwner.some((a) => a.id === ui.acct)) ui.acct = '';
  const sel = inOwner.filter((a) => !ui.acct || a.id === ui.acct);
  const ownerChips = M.owners.length > 1 ? `<div class="seg sm" id="im-owner">${['all', ...M.owners].map((o) => `<button data-o="${esc(o)}" class="${ui.owner === o ? 'on' : ''}">${o === 'all' ? '전체' : esc(o)}</button>`).join('')}</div>` : '';
  const acctSel = inOwner.length > 1 ? `<select id="im-acct" aria-label="계좌"><option value="">계좌 전체 (${inOwner.length}개)</option>${inOwner.map((a) => `<option value="${esc(a.id)}" ${ui.acct === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>` : '';
  return { P, M, ui, inOwner, sel, bar: `<div class="row wrap mb-s im-filter">${ownerChips}${acctSel}<span class="muted small">시세 ${esc(P.data.updated.slice(0, 10))} 수집</span></div>` };
}
function bindInvestMonth() {
  const o = $('#im-owner');
  if (o) o.onclick = (e) => { const b = e.target.closest('[data-o]'); if (b) { S.ui.im.owner = b.dataset.o; S.ui.im.acct = ''; renderApp(); } };
  const a = $('#im-acct');
  if (a) a.onchange = () => { S.ui.im.acct = a.value; renderApp(); };
  const t = $('#tr-tools');
  if (t) {
    t.oninput = t.onchange = () => { const f = (S.ui.tr ||= {}); for (const el of t.querySelectorAll('[data-f]')) f[el.dataset.f] = el.value; f.limit = 60; renderApp(); setTimeout(() => { const q = $('#tr-tools [data-f=q]'); if (q && document.activeElement !== q && f.q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 0); };
  }
  const ha = $('#im-hold-all');
  if (ha) ha.onclick = () => { S.ui.imHoldAll = !S.ui.imHoldAll; renderApp(); };
  const ib = $('#is-base');
  if (ib) ib.onchange = () => { S.ui.isBase = ib.value; renderApp(); };
  const ig = $('#is-group');
  if (ig) ig.onclick = (e) => { const b = e.target.closest('[data-g]'); if (b) { S.ui.isGroup = b.dataset.g; renderApp(); } };
  const more = $('#tr-more');
  if (more) more.onclick = () => { S.ui.tr.limit = (S.ui.tr.limit || 60) + 100; renderApp(); };
  const mk = $('#tr-mk');
  if (mk) mk.onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { (S.ui.tr ||= {}).mk = b.dataset.m; renderApp(); } };
}
/** 지수 월말 값(원화): KOSPI 그대로, S&P500은 × 환율 */
function indexMonthly(P) {
  if (typeof loadMarket === 'function' && !S.market?.data && !S.imMkWait) {
    S.imMkWait = true;
    Promise.resolve(loadMarket()).then(() => { S.imMkWait = false; if (S.market?.data && S.view === 'invest') renderApp(); });
  }
  const items = S.market?.data?.items;
  if (!items) return null;
  const end = (sym) => { const m = {}; for (const [d, v] of items[sym]?.series || []) m[d.slice(0, 7)] = v; return m; };
  const ks = end('^KS11'), sp = end('^GSPC');
  const spK = {}; for (const [ym, v] of Object.entries(sp)) { const fx = imFx(P, ym); if (fx) spK[ym] = v * fx; }
  return { ks, sp: spK };
}

// ───────── 요약: 투자원금 대비 월말 가치 ─────────
HELP['투자원금 (요약)'] = '투자에 넣은 돈입니다. 증권사 PDF 계좌는 <b>누적 순입금</b>(입금 − 출금)이고, 예수금·입출금 기록이 없는 ETF쇼핑 계좌는 <b>누적 순매수</b>(산 금액 − 판 금액)로 대신합니다.';
HELP['월말 가치'] = '그달 말일 기준으로 투자원금이 지금 얼마가 되었는지입니다. <b>평가금액 + 예수금</b>이며, 이미 판 종목의 손익(실현손익)과 배당은 예수금에 들어 있으므로 따로 더하지 않습니다. ETF쇼핑 계좌는 평가금액이고, 판 돈은 투자원금에서 이미 빠져 있어 실현손익이 손익에 함께 반영됩니다.';
HELP['손익'] = '월말 가치 − 투자원금입니다. 실현손익(판 종목)과 평가손익(들고 있는 종목), 배당이 모두 들어간 투자 결과입니다. 손익률 = 손익 ÷ 투자원금.';
function investSummaryHtml() {
  const s = imSelection();
  if (s.none) return '';
  if (s.wait) return `<section class="card"><h2>투자 요약</h2><p class="muted">${s.P?.status === 'error' ? '월말 종가 파일을 받지 못했습니다. 인터넷 연결을 확인하세요. 임의 값은 표시하지 않습니다.' : '월말 종가를 불러오는 중입니다…'}</p></section>`;
  const { M } = s;
  const all = M.accts;
  const months = [...new Set(all.flatMap((a) => a.out.map((o) => o.ym)))].sort();
  const done = months.filter((m) => m < curMonth());
  const base = months.includes(S.ui.isBase) ? S.ui.isBase : done.at(-1) || months.at(-1);
  const at = (a, m) => a.out.find((o) => o.ym === m);
  const sumAt = (accts, m) => { const t = { prin: 0, tot: 0, n: 0, miss: [] }; for (const a of accts) { const o = at(a, m); if (!o) { if (a.out[0].ym <= m) t.miss.push(a.name); continue; } t.prin += o.prin; t.tot += o.tot; t.n++; } return t; };
  const T = sumAt(all, base), gain = T.tot - T.prin;
  const hero = `<section class="card im-hero"><div class="ih-k">전체 투자 · <select id="is-base" aria-label="기준 월말">${months.slice().reverse().map((m) => `<option value="${m}" ${m === base ? 'selected' : ''}>${ymFull(m)}${m === curMonth() ? ' (진행 중)' : ' 말'}</option>`).join('')}</select> 기준 · ${T.n}개 계좌</div>
    <div class="is-row"><div><span class="muted small">투자원금 ${hb('투자원금 (요약)')}</span><b>${won(T.prin)}</b></div><span class="is-arrow">→</span><div><span class="muted small">월말 가치 ${hb('월말 가치')}</span><b>${won(T.tot)}</b></div></div>
    <div class="ih-v ${tone(gain)}">${sMan(gain)}원 <span class="ih-p">(${sPct(imPct(T.tot, T.prin))})</span> ${hb('손익')}</div>
    ${T.miss.length ? `<p class="warn small">${esc(T.miss.join(', '))}: 이 달 자료가 없어 합계에서 뺐습니다(자료가 끝난 계좌).</p>` : ''}</section>`;
  const gk = ['acct', 'owner', 'type'].includes(S.ui.isGroup) ? S.ui.isGroup : 'acct';
  const keyOf = { acct: (a) => a.name, owner: (a) => a.owner, type: (a) => a.type }[gk];
  const groups = [...new Set(all.map(keyOf))].map((k) => ({ k, accts: all.filter((a) => keyOf(a) === k) }));
  const rows = groups.map((g) => ({ ...g, ...sumAt(g.accts, base) })).filter((g) => g.n).sort((a, b) => b.tot - a.tot);
  const maxV = Math.max(1, ...rows.map((g) => Math.max(g.prin, g.tot)));
  const seg = `<div class="seg sm" id="is-group">${[['acct', '계좌별'], ['owner', '사람별'], ['type', '계좌 유형별']].map(([k, l]) => `<button data-g="${k}" class="${gk === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const cards = `<section class="card"><h2>나눠 보기 <span class="h-right">${seg}</span></h2>
    <div class="scroll"><table class="tbl num is-tbl"><thead><tr><th>${gk === 'acct' ? '계좌' : gk === 'owner' ? '사람' : '계좌 유형'}</th><th>투자원금</th><th>월말 가치</th><th class="is-bar-h">투자원금 vs 월말 가치</th><th>손익</th><th>손익률</th></tr></thead><tbody>
    ${rows.map((g) => { const gg = g.tot - g.prin; return `<tr><td><b>${esc(g.k)}</b>${gk === 'acct' ? `<div class="muted small">${esc(g.accts[0].owner)} · ${esc(g.accts[0].type)} · ${esc(g.accts[0].src)}</div>` : `<div class="muted small">${g.accts.length}개 계좌</div>`}</td>
      <td>${man(g.prin)}</td><td>${man(g.tot)}</td>
      <td class="is-bar"><span class="ib-p" style="width:${(g.prin / maxV) * 100}%"></span><span class="ib-v" style="width:${(g.tot / maxV) * 100}%;background:${upDn(gg)}"></span></td>
      <td class="${tone(gg)}">${sMan(gg)}</td><td class="${tone(gg)}"><b>${sPct(imPct(g.tot, g.prin))}</b></td></tr>`; }).join('')}
    </tbody><tfoot><tr><td><b>합계</b></td><td>${man(T.prin)}</td><td>${man(T.tot)}</td><td></td><td class="${tone(gain)}">${sMan(gain)}</td><td class="${tone(gain)}"><b>${sPct(imPct(T.tot, T.prin))}</b></td></tr></tfoot></table></div>
    <p class="muted small">회색 막대 = 투자원금, 색 막대 = 월말 가치(빨강 이익 · 파랑 손실).</p></section>`;
  // 월말 추이(전체): 계좌마다 자료가 끝난 뒤의 달은 빼지 않도록, 모든 계좌 자료가 있는 달까지만
  const endAll = all.reduce((m, a) => (a.out.at(-1).ym < m ? a.out.at(-1).ym : m), '9999-12');
  const tm = months.filter((m) => m <= endAll);
  const ser = tm.map((m) => ({ m, ...sumAt(all, m) }));
  const trend = `<section class="card"><h2>월말 추이 <span class="muted small">전체 계좌 · 투자원금 vs 월말 가치</span></h2>
    ${pairStackChart({ labels: ser.map((x) => (x.m === curMonth() ? `${ym(x.m)}*` : ym(x.m))), left: { name: '투자원금', values: ser.map((x) => x.prin), color: '#9aa5b1' }, stack: [{ name: '월말 가치', values: ser.map((x) => x.tot), color: 'var(--c-accent)' }] })}
    ${lineChartV({ labels: ser.map((x) => ym(x.m)), lines: [{ name: '손익률', values: ser.map((x) => imPct(x.tot, x.prin)), color: '#495057' }], fmt: (v) => `${v > 0 ? '+' : ''}${Math.round(v * 10) / 10}%`, height: 170 })}
    <p class="muted small">*는 진행 중인 달(최근 수집일 종가). 세부 내용(보유 종목·구성·지수 비교·월별 손익)은 <b>현황 분석</b>, 판 종목 복기는 <b>매매 이력</b> 탭에서 봅니다.</p></section>`;
  return `${hero}${cards}${trend}`;
}

// ───────── 현황 분석(세부) ─────────
function investMonthHtml() {
  const s = imSelection();
  if (s.none) return '';
  if (s.wait) return `<section class="card"><h2>투자 현황</h2><p class="muted">${s.P?.status === 'error' ? '월말 종가 파일(data/prices_monthly.json)을 받지 못했습니다. 인터넷 연결을 확인하세요. 임의 값은 표시하지 않습니다.' : '월말 종가를 불러오는 중입니다…'}</p></section>`;
  const { P, sel } = s;
  const rows = imCombine(sel);
  const r = periodRange('investMe', rows.map((x) => x.ym), { def: 'all' });
  if (r.empty) return '';
  if (r.unitSel === 'auto') r.unit = 'q'; // 기본 단위: 분기
  const B = bucketsOf(r.months, r.unit);
  const at = (b) => rows.find((x) => x.ym === b.months.at(-1));
  const hasCash = rows[0]?.cash != null;
  const end = rows.find((x) => x.ym === r.to) || rows.at(-1);
  const prevEnd = rows.filter((x) => x.ym < r.from).at(-1);
  const inRange = rows.filter((x) => r.set.has(x.ym));
  const endLabel = curMonth() === end.ym ? `${ymFull(end.ym)} 진행 중` : `${ymFull(end.ym)} 말`;
  const labels = B.map((b) => (b.months.at(-1) === curMonth() ? `${b.label}*` : b.label));
  const prinName = hasCash ? '투자원금' : '매입원금';
  const prinEnd = hasCash ? end.dep : end.cost;
  const gain = end.total - prinEnd;

  // ── 1. 맨 위 큰 숫자 ──
  const hero = `<section class="card im-hero"><div class="ih-k">지금 가치 ${hb('지금 가치')} <span class="muted small">${endLabel} · ${sel.length}개 계좌</span></div>
    <div class="ih-v">${won(end.total)}</div>
    <div class="ih-s"><b class="${tone(gain)}">${sMan(gain)}원 (${sPct(imPct(end.total, prinEnd))})</b> <span class="muted">${prinName} ${man(prinEnd)}원 대비</span></div>
    <div class="ih-s muted small">평가금액 ${man(end.val)}원${hasCash ? ` · 예수금 ${man(end.cash)}원` : ' · 예수금 자료 없음'}</div></section>`;
  // ── 2. 카드 ──
  let irr = null;
  if (hasCash && r.months.length >= 3) {
    const cf = inRange.filter((x) => x.depM).map((x) => [`${x.ym}-28`, -x.depM]);
    if (prevEnd) cf.unshift([`${prevEnd.ym}-28`, -prevEnd.total]);
    cf.push([`${end.ym}-28`, end.total]);
    irr = xirr(cf);
  }
  const sumReal = inRange.reduce((a, x) => a + x.realized, 0), sumFee = inRange.reduce((a, x) => a + x.fees, 0);
  const kpi = (k, v, d, cls = '') => `<div class="kpi"><div class="k-label">${k} ${hb(k.replace(/ \(.*\)$/, ''))}</div><div class="k-val ${cls}">${v}</div><span class="delta">${d}</span></div>`;
  const kpis = `<section class="kpis">
    ${kpi(prinName, `${man(prinEnd)}원`, hasCash ? '누적 순입금' : '예수금·입금 자료가 없어 매입원금으로 표시')}
    ${kpi('평가금액', `${man(end.val)}원`, `${end.n}종목 · 매입원금 ${man(end.cost)}원`)}
    ${kpi('현금 비중', hasCash ? pct((end.cash / (end.total || 1)) * 100) : '자료 없음', hasCash ? `예수금 ${man(end.cash)}원` : 'ETF쇼핑 자료에는 예수금이 없습니다')}
    ${hasCash ? kpi('계좌 수익률', sPct(imPct(end.total, end.dep)), `보유 종목 수익률 ${sPct(imPct(end.val, end.cost))}`, tone(end.total - end.dep)) : kpi('보유 종목 수익률', sPct(imPct(end.val, end.cost)), `평가손익 ${sMan(end.val - end.cost)}원`, tone(end.val - end.cost))}
    ${kpi('실현손익 (기간)', `${sMan(sumReal)}원`, hasCash ? `수수료·세금 ${man(sumFee)}원 차감 후` : '매도 차익 (수수료·세금 기록 없음)', tone(sumReal))}
    ${hasCash ? kpi('XIRR', irr == null ? '미확보' : sPct(irr), '입금 시점을 반영한 연 수익률', tone(irr)) : ''}
  </section>`;

  // ── 3. 국내·미국 구성 + 보유 종목 ──
  const merged = new Map();
  for (const h of end.hold) {
    const k = `${h.mk}|${h.code || imNorm(h.name)}`;
    const o = merged.get(k) || { mk: h.mk, code: h.code, name: h.name, q: 0, cost: 0, val: 0, px: h.px, accts: new Set() };
    o.q += h.q; o.cost += h.cost; o.val += h.val; o.accts.add(h.acct); if (h.px != null) o.px = h.px;
    merged.set(k, o);
  }
  const H = [...merged.values()].sort((a, b) => b.val - a.val);
  const totV = H.reduce((a, h) => a + h.val, 0) || 1;
  const fxEnd = imFx(P, end.ym);
  const krEtf = new Set(P.data.krEtf || []), usEtf = new Set(P.data.usEtf || []);
  const KR_ETF_RX = /^(KODEX|TIGER|ACE|RISE|KBSTAR|SOL|PLUS|HANARO|KOSEF|ARIRANG|TIME|KoAct|1Q|WON|BNK|TREX|UNICORN|KIWOOM|FOCUS|ITF|마이다스|파워|히어로즈|에셋플러스|마이티)\b/i;
  const typeOf = (h) => (h.mk === 'US' ? (usEtf.has(h.code) ? '미국 ETF' : '미국 주식') : (krEtf.has(h.code) || KR_ETF_RX.test(h.name) ? '국내 ETF' : '국내 주식'));
  const comp = (mk, pal) => {
    const list = H.filter((h) => h.mk === mk);
    const sum = list.reduce((a, h) => a + h.val, 0);
    if (!sum) return `<section class="card"><h2>${mk === 'KR' ? '<span class="mkb kr">KR</span> 국내 주식·ETF' : '<span class="mkb us">US</span> 미국 주식·ETF'}</h2><p class="muted">보유 종목이 없습니다.${mk === 'US' ? ' 미국 종목을 사면 여기에 나옵니다.' : ''}</p></section>`;
    const top = list.slice(0, 9), etc = list.slice(9);
    const items = [...top.map((h, i) => ({ name: h.name, value: h.val, color: pal[i % pal.length] })), ...(etc.length ? [{ name: `기타 ${etc.length}개`, value: etc.reduce((a, h) => a + h.val, 0), color: '#b8c0c8' }] : [])];
    const usdSum = mk === 'US' && fxEnd ? sum / fxEnd : null;
    return `<section class="card"><h2>${mk === 'KR' ? '<span class="mkb kr">KR</span> 국내 주식·ETF' : '<span class="mkb us">US</span> 미국 주식·ETF'} <span class="h-right">${usdSum ? `${usd(usdSum, 0)} <span class="muted small">≈ ${man(sum)}원</span>` : `${won(sum)}`}</span></h2>
      ${donut(items, { center: pct((sum / totV) * 100), sub: '전체 중 비중' })}</section>`;
  };
  const showAll = S.ui.imHoldAll;
  const hRows = (showAll ? H : H.slice(0, 15)).map((h) => {
    const ret = imPct(h.val, h.cost), us = h.mk === 'US';
    const avgN = us && fxEnd ? h.cost / h.q / fxEnd : h.cost / h.q;
    return `<tr><td><div class="nm"><span class="mkb ${us ? 'us' : 'kr'}">${us ? 'US' : 'KR'}</span><b>${esc(h.name)}</b></div><div class="muted small">${esc(h.code || '')} · ${esc(typeOf(h))}${h.accts.size > 1 ? ` · ${h.accts.size}개 계좌` : ` · ${esc([...h.accts][0] || '')}`}</div></td>
      <td>${pct((h.val / totV) * 100)}</td><td>${h.q % 1 ? h.q.toFixed(4) : nf.format(h.q)}</td>
      <td>${us ? usd(avgN) : nf.format(Math.round(avgN))}</td><td>${h.px == null ? '-' : us ? usd(h.px) : nf.format(Math.round(h.px))}</td>
      <td>${man(h.val)}${us && fxEnd ? `<div class="muted small">${usd(h.val / fxEnd, 0)}</div>` : ''}</td><td class="${tone(h.val - h.cost)}">${sMan(h.val - h.cost)}</td><td class="${tone(ret)}"><b>${sPct(ret)}</b></td></tr>`;
  }).join('');
  const holdTbl = `<section class="card"><h2>보유 종목 <span class="muted small">${endLabel} · ${H.length}종목 · 평가금액 순</span></h2>
    <div class="scroll"><table class="tbl num im-tbl"><thead><tr><th>종목</th><th>비중</th><th>수량</th><th>평단가</th><th>종가</th><th>평가금액 ${hb('평가금액')}</th><th>평가손익</th><th>수익률</th></tr></thead><tbody>${hRows || '<tr><td colspan="8" class="muted">없음</td></tr>'}</tbody></table></div>
    ${H.length > 15 ? `<div class="row mt-s"><button id="im-hold-all">${showAll ? '상위 15개만 보기' : `전체 ${H.length}종목 보기`}</button></div>` : ''}</section>`;
  const heat = `<section class="card"><h2>포트폴리오 히트맵 ${hb('히트맵')} <span class="muted small">크기 = 비중 · 색 = 수익률</span></h2>${treemapHtml([
    { name: '국내 ETF', items: H.filter((h) => typeOf(h) === '국내 ETF').map((h) => ({ name: h.name, value: h.val, ret: imPct(h.val, h.cost) })) },
    { name: '국내 주식', items: H.filter((h) => typeOf(h) === '국내 주식').map((h) => ({ name: h.name, value: h.val, ret: imPct(h.val, h.cost) })) },
    { name: '미국 ETF', items: H.filter((h) => typeOf(h) === '미국 ETF').map((h) => ({ name: h.code || h.name, value: h.val, ret: imPct(h.val, h.cost) })) },
    { name: '미국 주식', items: H.filter((h) => typeOf(h) === '미국 주식').map((h) => ({ name: h.code || h.name, value: h.val, ret: imPct(h.val, h.cost) })) },
  ])}</section>`;

  // ── 4. 투자 성과 vs 지수 ──
  const IX = indexMonthly(P);
  let perf = '';
  {
    const ms = rows.filter((x) => x.ym <= r.to);
    const sim = (map) => { if (!map) return null; let u = 0; return ms.map((x) => { const v = map[x.ym]; if (!v) return null; u += x.flow / v; return u * v; }); };
    const ks = sim(IX?.ks), sp = sim(IX?.sp);
    const idx = ms.map((x, i) => ({ ...x, ks: ks?.[i], sp: sp?.[i] })).filter((x) => r.set.has(x.ym));
    const lab = idx.map((x) => (x.ym === curMonth() ? `${ym(x.ym)}*` : ym(x.ym)));
    const e = idx.at(-1);
    const chip = (k, v, base, color) => `<div class="pf-chip" style="--cc:${color}"><span>${k}</span><b>${v == null ? '미확보' : `${man(v)}원`}</b>${base != null && v != null ? `<em class="${tone(v - base)}">${sPct(imPct(v, base))}</em>` : ''}</div>`;
    perf = `<section class="card"><h2>투자 성과 ${hb('지수 비교')} <span class="muted small">같은 날 같은 금액을 지수에 넣었다면</span></h2>
      <div class="pf-chips">${chip(hasCash ? '투자원금(누적)' : '순매수 누적', e?.principal, null, '#8a94a0')}${chip('내 포트폴리오', e?.total, e?.principal, 'var(--c-accent)')}${chip('KOSPI였다면', e?.ks, e?.principal, '#e8590c')}${chip('S&P500이었다면', e?.sp, e?.principal, '#7048e8')}</div>
      ${IX ? lineChartV({ labels: lab, lines: [{ name: hasCash ? '투자원금(누적)' : '순매수 누적', values: idx.map((x) => x.principal), color: '#8a94a0', dash: true, noLabels: true }, { name: '내 포트폴리오', values: idx.map((x) => x.total), color: 'var(--c-accent)' }, { name: 'KOSPI였다면', values: idx.map((x) => x.ks), color: '#e8590c', noLabels: true }, { name: 'S&P500이었다면', values: idx.map((x) => x.sp), color: '#7048e8', noLabels: true }] }) : '<p class="muted">지수 자료(data/market.json)를 불러오는 중이거나 받지 못했습니다.</p>'}
      <p class="muted small">${hasCash ? '달마다 넣은 돈을 그달 말 지수로 샀다고 보고 계산합니다.' : '예수금 자료가 없어 달마다의 순매수(매수 − 매도)를 지수로 샀다고 보고 계산합니다.'} S&P500은 원/달러 환율을 반영한 원화 기준입니다.</p></section>`;
  }
  // ── 5. 월별 수익/손실 ──
  const plM = {};
  rows.forEach((x, i) => { const prev = rows[i - 1]; plM[x.ym] = x.total - (prev ? prev.total : 0) - x.flow; });
  const plB = B.map((b) => b.months.reduce((a, m) => a + (plM[m] || 0), 0));
  let cum = 0; const cumB = plB.map((v) => (cum += v));
  const monthly = `<section class="card"><h2>${r.unit === 'm' ? '월별' : r.unit === 'q' ? '분기별' : '연도별'} 수익/손실 ${hb('월별 손익')} <span class="muted small">넣은 돈 효과를 뺀 투자 손익 · 빨강 이익 / 파랑 손실</span></h2>
    ${signBarChart({ labels, bars: [{ name: '기간 손익', values: plB }], line: { name: '누적', values: cumB, color: '#495057' } })}
    <p class="muted small">기간 합계 <b class="${tone(cum)}">${sMan(cum)}원</b> · 그중 실현손익 ${sMan(sumReal)}원, 나머지는 아직 팔지 않은 종목의 평가손익 변화입니다.</p></section>`;
  // ── 6. 투자원금과 지금 가치 + 수익률 ──
  const chart = pairStackChart({
    labels,
    left: { name: hasCash ? '투자원금' : '매입원금', values: B.map((b) => (hasCash ? at(b)?.dep : at(b)?.cost) ?? null), color: '#9aa5b1' },
    stack: [...(hasCash ? [{ name: '예수금', values: B.map((b) => at(b)?.cash ?? null), color: '#b9d3ea' }] : []), { name: '평가금액', values: B.map((b) => at(b)?.val ?? null), color: 'var(--c-accent)' }],
  });
  const retLines = [{ name: '보유 종목 수익률', values: B.map((b) => { const x = at(b); return x ? imPct(x.val, x.cost) : null; }), color: 'var(--c-accent)' }];
  if (hasCash) retLines.push({ name: '계좌 수익률', values: B.map((b) => { const x = at(b); return x ? imPct(x.total, x.dep) : null; }), color: '#495057', dash: true });
  const trend = `<section class="card"><h2>${hasCash ? '투자원금' : '매입원금'}과 지금 가치 ${hb(hasCash ? '투자원금' : '매입원금')} <span class="muted small">${hasCash ? '왼쪽 = 투자원금 · 오른쪽 = 예수금(아래) + 평가금액(위)' : '왼쪽 = 매입원금 · 오른쪽 = 평가금액'}</span></h2>${chart}
    <p class="muted small">막대는 묶음(${r.unit === 'q' ? '분기' : r.unit === 'y' ? '연' : '월'})의 마지막 달 말일 기준입니다. *는 진행 중인 달(최근 수집일 종가).</p></section>
    <section class="card"><h2>수익률 ${hb('보유 종목 수익률')}${hasCash ? hb('계좌 수익률') : ''}</h2>${lineChartV({ labels, lines: retLines, fmt: (v) => `${v > 0 ? '+' : ''}${Math.round(v * 10) / 10}%` })}</section>`;
  // ── 7. 리스크 점검·구성 ──
  const top3 = H.slice(0, 3).reduce((a, h) => a + h.val, 0) / totV * 100;
  const usV = H.filter((h) => h.mk === 'US').reduce((a, h) => a + h.val, 0);
  const krwV = totV - usV + (hasCash ? end.cash : 0), allV = totV + (hasCash ? end.cash : 0);
  const types = ['국내 주식', '국내 ETF', '미국 주식', '미국 ETF'].map((t) => ({ t, v: H.filter((h) => typeOf(h) === t).reduce((a, h) => a + h.val, 0) }));
  const acctV = {}; for (const h of end.hold) acctV[h.acct] = (acctV[h.acct] || 0) + h.val;
  const risk = `<div class="grid3 im-risk">
    <section class="card"><h2>리스크 점검 ${hb('집중도')}</h2>${barRows([
      { name: '상위 3종목 집중도', pct: top3, color: top3 > 50 ? IM_UP : 'var(--c-accent)' },
      { name: `최대 비중 · ${H[0]?.name || '-'}`, pct: H[0] ? (H[0].val / totV) * 100 : 0, color: '#e8590c' },
      { name: '해외(미국) 비중', pct: (usV / totV) * 100, color: '#7048e8' }])}</section>
    <section class="card"><h2>통화 노출 ${hb('통화 노출')}</h2>${barRows([{ name: '원화', pct: (krwV / (allV || 1)) * 100, sub: man(krwV), color: KR_PAL[2] }, { name: '달러', pct: (usV / (allV || 1)) * 100, sub: man(usV), color: US_PAL[0] }])}</section>
    <section class="card"><h2>자산 유형 ${hb('자산 유형')}</h2>${barRows(types.map((x, i) => ({ name: x.t, pct: (x.v / totV) * 100, sub: man(x.v), color: [KR_PAL[1], KR_PAL[4], US_PAL[0], US_PAL[3]][i] })))}</section>
    <section class="card"><h2>계좌별 비중</h2>${barRows(Object.entries(acctV).sort((a, b) => b[1] - a[1]).map(([k, v], i) => ({ name: k, pct: (v / totV) * 100, sub: man(v), color: KR_PAL[i % KR_PAL.length] })))}</section>
  </div>`;
  // ── 8. 표 ──
  const tbl = `<details class="card"><summary>월말 숫자 표 <span class="muted small">${ym(r.from)} ~ ${ym(r.to)}</span></summary><div class="scroll"><table class="tbl num"><thead><tr><th>월말</th><th>종목</th>${hasCash ? `<th>투자원금 ${hb('투자원금')}</th>` : ''}<th>매입원금 ${hb('매입원금')}</th><th>평가금액 ${hb('평가금액')}</th>${hasCash ? `<th>예수금 ${hb('예수금')}</th><th>계좌 총액</th><th>계좌 수익률</th>` : ''}<th>보유 수익률</th><th>실현손익</th></tr></thead><tbody>
    ${inRange.slice().reverse().map((x) => `<tr><td class="nowrap">${ym(x.ym)}${x.ym === curMonth() ? '*' : ''}</td><td>${x.n}</td>${hasCash ? `<td>${man(x.dep)}</td>` : ''}<td>${man(x.cost)}</td><td>${man(x.val)}</td>${hasCash ? `<td>${man(x.cash)}</td><td>${man(x.total)}</td><td class="${tone(x.total - x.dep)}">${sPct(imPct(x.total, x.dep))}</td>` : ''}<td class="${tone(x.val - x.cost)}">${sPct(imPct(x.val, x.cost))}</td><td class="${tone(x.realized)}">${sMan(x.realized)}</td></tr>`).join('')}
    </tbody></table></div><p class="muted small">매입원금 = 말일까지 들고 있는 종목을 사는 데 들어간 돈(남은 수량 × 평균단가). 이미 판 종목은 빠집니다.</p></details>`;
  const st = S.store;
  const acctTbl = `<details class="card"><summary>계좌별 현황 <span class="muted small">${s.inOwner.length}개 · 자료 출처와 기간</span></summary><div class="scroll"><table class="tbl num"><thead><tr><th>계좌</th><th>구분</th><th>자료</th><th>기간</th><th>매입원금</th><th>평가금액</th><th>보유 수익률</th></tr></thead><tbody>
    ${s.inOwner.map((a) => { const o = a.out.at(-1); return `<tr><td>${esc(a.name)}</td><td>${esc(a.owner)}</td><td>${esc(a.src)}</td><td class="nowrap">${ym(a.out[0].ym)}~${ym(o.ym)}</td><td>${man(o.cost)}</td><td>${man(o.val)}</td><td class="${tone(o.val - o.cost)}">${sPct(imPct(o.val, o.cost))}</td></tr>`; }).join('')}
    </tbody></table></div>
    ${sel.some((a) => a.miss.length) ? `<p class="warn small">월말 종가를 찾지 못해 매입원금으로 대신 넣은 종목: ${esc([...new Set(sel.flatMap((a) => a.miss))].join(', '))}</p>` : ''}
    ${sel.some((a) => a.usSkip) ? '<p class="muted small">증권사 PDF의 달러가 아닌 외화 종목은 환율 자료가 없어 이 화면에서 뺐습니다.</p>' : ''}
    ${(st.etf?.warn || []).length && sel.some((a) => a.src === 'ETF쇼핑') ? `<p class="warn small">ETF쇼핑 자료 점검: ${st.etf.warn.map(esc).join(' / ')}</p>` : ''}</details>`;
  const how = `<details class="card calc-box"><summary>이 숫자는 이렇게 계산합니다</summary><ul class="small">
    <li>평가금액 = 말일 보유 수량 × 그달 마지막 거래일 종가. 미국 종목은 달러 종가 × 그달 말 원/달러 환율.</li>
    <li>매입원금 = 남은 수량 × 평균단가(이동평균). 판 수량만큼 평균단가로 줄어듭니다.</li>
    <li>투자원금 = 증권사 PDF의 입금 − 출금 누적(계좌 시작 시점 예수금 포함).</li>
    <li>월별 손익 = 이번 달 말 가치 − 지난달 말 가치 − 이번 달 넣은 돈(예수금 자료가 없으면 순매수).</li>
    <li>병합·분할은 수정주가에 맞춰 이전 수량을 바꿔 계산합니다. 진행 중인 달(*)은 최근 수집일 종가를 씁니다.</li></ul></details>`;
  return `${s.bar}${periodBar(r, { what: '투자 현황' })}${hero}${kpis}
  <div class="grid2">${comp('KR', KR_PAL)}${comp('US', US_PAL)}</div>
  ${holdTbl}${heat}${perf}${monthly}${trend}${risk}${tbl}${acctTbl}${how}`;
}

// ───────── 매매 이력 ─────────
function viewTradeHistory(el) {
  const s = imSelection();
  if (s.none) { el.innerHTML = '<section class="card"><h2>매매 기록이 없습니다</h2><p class="muted">설정 → ① 자료 넣기에서 증권사 거래내역 PDF나 ETF쇼핑 포트폴리오 엑셀을 넣으면 매매 이력이 나옵니다.</p></section>'; return; }
  if (s.wait) { el.innerHTML = `<section class="card"><p class="muted">${s.P?.status === 'error' ? '종가 파일을 받지 못했습니다.' : '종가를 불러오는 중입니다…'}</p></section>`; return; }
  const { P, sel } = s;
  const f = (S.ui.tr ||= { mk: 'all', q: '', pl: '', sort: 'd', limit: 60 });
  const lastM = P.data.months.at(-1), fxNow = imFx(P, lastM);
  // 같은 날·같은 계좌·같은 종목 매도는 한 줄로
  const g = new Map();
  for (const a of sel) for (const t of a.sells) {
    const k = `${t.acct}|${t.d}|${t.mk}|${t.code || imNorm(t.name)}`;
    const o = g.get(k) || { ...t, q: 0, proceeds: 0, realized: 0, costSold: 0, openD: t.openD };
    o.q += t.q; o.proceeds += t.proceeds; o.realized += t.realized; o.costSold += t.avg * t.q; o.left = t.left; if (t.openD && (!o.openD || t.openD < o.openD)) o.openD = t.openD;
    g.set(k, o);
  }
  const all = [...g.values()].map((t) => {
    const nowPx = t.code ? imPx(P, t.mk, t.code, lastM) : null;
    const nowK = nowPx == null ? null : t.mk === 'US' ? nowPx * (fxNow || 0) : nowPx;
    const sellPxN = t.mk === 'US' ? t.proceeds / t.q / (imFx(P, t.d.slice(0, 7)) || 1) : t.proceeds / t.q;
    const ifHeld = nowK == null ? null : nowK * t.q - t.proceeds;
    const days = t.openD ? Math.max(0, Math.round((Date.parse(t.d) - Date.parse(t.openD)) / 864e5)) : null;
    return { ...t, ret: t.costSold ? (t.realized / t.costSold) * 100 : null, nowPx, sellPxN, ifHeld, after: nowPx == null ? null : (nowPx / sellPxN - 1) * 100, days };
  });
  const months = [...new Set(all.map((t) => t.d.slice(0, 7)))].sort();
  const r = periodRange('investTrade', months.length ? months : [curMonth()], { def: 'all' });
  const mkOk = (t) => f.mk === 'all' || t.mk === f.mk;
  const inR = all.filter((t) => r.set.has(t.d.slice(0, 7)) && mkOk(t));
  const sum = (arr, k) => arr.reduce((a, x) => a + (x[k] || 0), 0);
  const real = sum(inR, 'realized'), costS = sum(inR, 'costSold');
  // 배당: 증권사 PDF 자료(원화)
  const rowsC = imCombine(sel);
  const divKnown = sel.some((a) => a.hasCash), div = f.mk === 'US' ? 0 : rowsC.filter((x) => r.set.has(x.ym)).reduce((a, x) => a + (x.div || 0), 0);
  const wins = inR.filter((t) => t.realized > 0).length, loss = inR.filter((t) => t.realized < 0).length;
  const withD = inR.filter((t) => t.days != null);
  const best = inR.filter((t) => t.ret != null).sort((a, b) => b.ret - a.ret)[0], worst = inR.filter((t) => t.ret != null).sort((a, b) => a.ret - b.ret)[0];
  const mkSeg = `<div class="seg sm" id="tr-mk">${[['all', '합계'], ['KR', '국내'], ['US', '미국']].map(([k, l]) => `<button data-m="${k}" class="${f.mk === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const hero = `<section class="card im-hero"><div class="ih-k">전체 매매 결과 <span class="muted small">${ym(r.from)} ~ ${ym(r.to)} · 매도 ${nf.format(inR.length)}건</span> <span class="h-right">${mkSeg}</span></div>
    <div class="ih-v ${tone(real + (divKnown ? div : 0))}">${sMan(real + (divKnown ? div : 0))}원 <span class="ih-p">(${sPct(costS ? ((real + (divKnown ? div : 0)) / costS) * 100 : null)})</span></div>
    <div class="ih-split"><div><span class="muted small">매도 차익 ${hb('매도 차익')}</span><b class="${tone(real)}">${sMan(real)}원</b></div><div><span class="muted small">배당 ${hb('배당')}</span><b>${divKnown ? `${sMan(div)}원` : '자료 없음'}</b></div></div></section>`;
  const kc = (k, v, d, cls = '') => `<div class="kpi"><div class="k-label">${k} ${hb(k)}</div><div class="k-val ${cls}">${v}</div><span class="delta">${d}</span></div>`;
  const kpis = `<section class="kpis">
    ${kc('승률', inR.length ? pct((wins / inR.length) * 100) : '-', `${wins}승 ${loss}패${inR.length - wins - loss ? ` ${inR.length - wins - loss}무` : ''}`, wins >= loss ? 'pos' : 'neg')}
    ${kc('평균 보유기간', withD.length ? `${Math.round(sum(withD, 'days') / withD.length)}일` : '-', `${new Set(inR.map((t) => t.code || t.name)).size}종목`)}
    <div class="kpi"><div class="k-label">최고 수익률</div><div class="k-val pos">${best ? sPct(best.ret) : '-'}</div><span class="delta">${best ? esc(best.name) : ''}</span></div>
    <div class="kpi"><div class="k-label">최저 수익률</div><div class="k-val neg">${worst ? sPct(worst.ret) : '-'}</div><span class="delta">${worst ? esc(worst.name) : ''}</span></div></section>`;
  const B = bucketsOf(r.months, r.unit);
  const gainB = B.map((b) => inR.filter((t) => b.months.includes(t.d.slice(0, 7)) && t.realized > 0).reduce((a, t) => a + t.realized, 0));
  const lossB = B.map((b) => inR.filter((t) => b.months.includes(t.d.slice(0, 7)) && t.realized < 0).reduce((a, t) => a + t.realized, 0));
  let c2 = 0; const cumB = B.map((b, i) => (c2 += gainB[i] + lossB[i]));
  const flow = `<section class="card"><h2>수익 흐름 <span class="muted small">매도로 확정된 이익(빨강)·손실(파랑)</span></h2>${signBarChart({ labels: B.map((b) => b.label), bars: [{ name: '이익', values: gainB, color: IM_UP }, { name: '손실', values: lossB, color: IM_DN }], line: { name: '누적', values: cumB, color: '#495057' } })}</section>`;
  // 연도별 성과
  const years = [...new Set(inR.map((t) => t.d.slice(0, 4)))].sort().reverse();
  const yRow = (y) => {
    const ts = inR.filter((t) => t.d.startsWith(y)), ms = rowsC.filter((x) => x.ym.startsWith(y));
    const re = sum(ts, 'realized'), cs = sum(ts, 'costSold'), dv = f.mk === 'US' ? 0 : ms.reduce((a, x) => a + (x.div || 0), 0);
    const buyY = f.mk === 'all' ? ms.reduce((a, x) => a + x.buy, 0) : null, sellY = sum(ts, 'proceeds');
    return `<tr><td><b>${y}</b></td><td>${buyY == null ? '-' : man(buyY)}</td><td>${man(sellY)}</td><td class="${tone(re)}">${sMan(re)}</td><td>${divKnown ? sMan(dv) : '-'}</td><td class="${tone(re + dv)}"><b>${sMan(re + dv)}</b></td><td class="${tone(re)}">${sPct(cs ? (re / cs) * 100 : null)}</td><td>${nf.format(ts.length)}</td></tr>`;
  };
  const ytbl = `<section class="card"><h2>연도별 성과</h2><div class="scroll"><table class="tbl num"><thead><tr><th>연도</th><th>매수</th><th>매도</th><th>매도 차익 ${hb('매도 차익')}</th><th>배당</th><th>합계 수익</th><th>매매 수익률 ${hb('매매 수익률')}</th><th>매도 건수</th></tr></thead><tbody>${years.map(yRow).join('') || '<tr><td colspan="8" class="muted">없음</td></tr>'}</tbody></table></div></section>`;
  // 종목별 매매 이력
  const q = (f.q || '').trim().toLowerCase();
  let list = inR.filter((t) => (!q || t.name.toLowerCase().includes(q) || (t.code || '').toLowerCase().includes(q)) && (!f.pl || (f.pl === 'win' ? t.realized > 0 : f.pl === 'loss' ? t.realized < 0 : f.pl === 'good' ? t.ifHeld != null && t.ifHeld <= 0 : t.ifHeld != null && t.ifHeld > 0)));
  const SORTS = { d: (a, b) => b.d.localeCompare(a.d), gain: (a, b) => b.realized - a.realized, loss: (a, b) => a.realized - b.realized, ret: (a, b) => (b.ret ?? -1e9) - (a.ret ?? -1e9), days: (a, b) => (b.days ?? -1) - (a.days ?? -1), miss: (a, b) => (b.ifHeld ?? -1e12) - (a.ifHeld ?? -1e12) };
  list.sort(SORTS[f.sort] || SORTS.d);
  const lim = f.limit || 60, shown = list.slice(0, lim);
  const px = (t, v) => (v == null ? '-' : t.mk === 'US' ? usd(v) : nf.format(Math.round(v)));
  const tr = shown.map((t) => `<tr><td><div class="nm"><span class="mkb ${t.mk === 'US' ? 'us' : 'kr'}">${t.mk}</span><b>${esc(t.name)}</b> <span class="tag ${t.left > 1e-9 ? 'part' : 'all'}">${t.left > 1e-9 ? '일부 보유' : '전체 매도'}</span></div><div class="muted small">${esc(t.code || '')} · ${esc(t.acctName)}</div></td>
    <td class="nowrap">${t.d.slice(2).replace(/-/g, '.')}</td><td>${t.q % 1 ? t.q.toFixed(4) : nf.format(t.q)}</td><td>${px(t, t.sellPxN)}</td>
    <td class="${tone(t.realized)}"><b>${sMan(t.realized)}</b></td><td class="${tone(t.ret)}">${sPct(t.ret)}</td>
    <td>${px(t, t.nowPx)}<div class="small ${tone(t.after)}">${t.after == null ? '' : sPct(t.after)}</div></td>
    <td class="${tone(t.ifHeld)}">${t.ifHeld == null ? '-' : sMan(t.ifHeld)}</td>
    <td class="ox">${t.ifHeld == null ? '-' : t.ifHeld <= 0 ? '<b class="o">O</b>' : '<b class="x">X</b>'}</td>
    <td class="nowrap small">${t.openD ? `${t.openD.slice(2).replace(/-/g, '.')} ~ ${t.d.slice(2).replace(/-/g, '.')}` : '-'}<div class="muted">${t.days == null ? '' : `${t.days}일`}</div></td></tr>`).join('');
  const tools = `<div class="row wrap mb-s" id="tr-tools"><input data-f="q" placeholder="종목 검색" value="${esc(f.q || '')}" class="w-sm">
    <select data-f="pl"><option value="">전체</option><option value="win" ${f.pl === 'win' ? 'selected' : ''}>이익만</option><option value="loss" ${f.pl === 'loss' ? 'selected' : ''}>손실만</option><option value="good" ${f.pl === 'good' ? 'selected' : ''}>잘 판 것(O)</option><option value="bad" ${f.pl === 'bad' ? 'selected' : ''}>아쉬운 것(X)</option></select>
    <select data-f="sort">${[['d', '최근 매도순'], ['gain', '차익 큰 순'], ['loss', '손실 큰 순'], ['ret', '수익률 높은 순'], ['days', '보유기간 긴 순'], ['miss', '안 팔았다면 큰 순']].map(([k, l]) => `<option value="${k}" ${f.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <span class="muted small">${nf.format(list.length)}건</span></div>`;
  const goodN = list.filter((t) => t.ifHeld != null && t.ifHeld <= 0).length, judged = list.filter((t) => t.ifHeld != null).length;
  const missSum = list.reduce((a, t) => a + (t.ifHeld || 0), 0);
  const ttbl = `<section class="card"><h2>종목별 매매 이력 <span class="muted small">매도 기준 · 같은 날 같은 종목은 한 줄</span></h2>
    <p class="small">판 뒤 가격이 내려간 '잘 판' 매도 <b>${goodN}</b> / ${judged}건 · 모두 안 팔고 들고 있었다면 지금 <b class="${tone(missSum)}">${sMan(missSum)}원</b> ${missSum > 0 ? '더 벌었습니다' : '덜 벌었습니다'}.</p>
    ${tools}<div class="scroll"><table class="tbl num im-tbl tr-tbl"><thead><tr><th>종목</th><th>매도일</th><th>수량</th><th>매도가</th><th>매도 차익 ${hb('매도 차익')}</th><th>수익률</th><th>최근 종가<div class="muted small">매도 후</div></th><th>안 팔았다면 ${hb('안 팔았다면')}</th><th>잘 팔았나 ${hb('잘 팔았나')}</th><th>보유 기간 ${hb('보유 기간')}</th></tr></thead><tbody>${tr || '<tr><td colspan="10" class="muted">조건에 맞는 매도가 없습니다</td></tr>'}</tbody></table></div>
    ${list.length > lim ? `<div class="row mt-s"><button id="tr-more">더 보기 (${nf.format(list.length - lim)}건 남음)</button></div>` : ''}</section>`;
  const how = `<details class="card calc-box"><summary>이 숫자는 이렇게 계산합니다</summary><ul class="small">
    <li>매도 차익 = 판 금액 − 판 수량 × 평균단가(이동평균). 증권사 PDF는 수수료·세금을 뺀 금액입니다.</li>
    <li>수익률 = 매도 차익 ÷ 판 수량의 매입원금.</li>
    <li>최근 종가 = 시세 파일의 마지막 수집일(${esc(P.data.updated.slice(0, 10))}) 종가. 매도 후 % = 최근 종가 ÷ 매도가 − 1.</li>
    <li>안 팔았다면 = 최근 종가 × 판 수량 − 판 금액. 양수면 판 뒤 더 올랐다는 뜻(X), 0 이하면 잘 판 것(O).</li>
    <li>보유 기간 = 수량이 0에서 늘어난 날(처음 산 날)부터 판 날까지.</li></ul></details>`;
  el.innerHTML = `${s.bar}${periodBar(r, { what: '매도일' })}${hero}${kpis}${flow}${ytbl}${ttbl}${how}`;
  bindInvestMonth();
}
