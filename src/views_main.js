// 셀프자산관리 — 메뉴 체계: 홈(전체 현황) → 현금·소비 → 투자 → 부동산 → 금융 → 기타 → 점검·전략 → 설정

const TABS = [
  { k: 'home', l: '홈', full: '홈', c: '#1f4d3a' },
  { k: 'cash', l: '현금', full: '현금·소비', c: '#3b63c4' },
  { k: 'invest', l: '투자', full: '투자', c: '#2f7d5b' },
  { k: 'estate', l: '부동산', full: '부동산', c: '#8a6fb0' },
  { k: 'finance', l: '금융', full: '금융', c: '#2b9aa8' },
  { k: 'etc', l: '기타', full: '기타 자산', c: '#8a8780' },
  { k: 'check', l: '점검', full: '점검·전략', c: '#b7791f' },
  { k: 'data', l: '설정', full: '설정', c: '#6b6a65' },
];
/** 메뉴 아이콘(넓은 화면 위 메뉴에서만 보임) */
const TAB_ICON = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
  cash: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12.5h2"/><path d="M3 10h18"/>',
  invest: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  estate: '<path d="M4 21V5l8-2v18"/><path d="M12 9l8 2.5V21"/><path d="M2 21h20"/><path d="M7 8h2M7 12h2M7 16h2M15 14h2M15 17.5h2"/>',
  finance: '<path d="M3 9.5 12 4l9 5.5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M3 20.5h18"/>',
  etc: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
  check: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="m9 13 2 2 4-4"/>',
  data: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
};
// 예전 화면 이름 → 새 메뉴·하위 탭
const ALIAS = { asset: ['home'], spend: ['cash', 'spend'], tx: ['cash', 'tx'], review: ['check', 'review'], outlook: ['check', 'issues'] };
function go(view, sub) {
  if (view === 'data' && !sub) sub = 'import';
  const a = ALIAS[view];
  if (a) { view = a[0]; sub = sub || a[1]; }
  closeDetail();
  S.view = view;
  if (sub) (S.ui.sub ||= {})[view] = sub;
  renderApp(); window.scrollTo(0, 0);
}
function subTabs(view, items) {
  const cur = (S.ui.sub ||= {})[view] && items.some(([k]) => k === S.ui.sub[view]) ? S.ui.sub[view] : items[0][0];
  S.ui.sub[view] = cur;
  return { cur, html: `<div class="subtabs">${items.map(([k, l]) => `<button data-sub="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>` };
}
function bindSubTabs(main, view) {
  const el = main.querySelector('.subtabs');
  if (el) el.onclick = (e) => { const b = e.target.closest('[data-sub]'); if (b) { S.ui.sub[view] = b.dataset.sub; renderApp(); } };
}
/** 메뉴 머리말 + 하위 탭 + 하위 화면 영역 */
function tabShell(main, view, title, items, desc = '') {
  const t = TABS.find((x) => x.k === view);
  const st = subTabs(view, items);
  main.innerHTML = `<header class="tab-head" style="--tc:${t.c}"><h1>${title}</h1>${desc ? `<p class="muted small">${desc}</p>` : ''}${items.length > 1 ? st.html : ''}</header><div id="sub" class="sub"></div>`;
  bindSubTabs(main, view);
  return { cur: st.cur, el: $('#sub') };
}

// ───────── 바로가기 버튼 ─────────
const LINKS = {
  stockKR: [['네이버 증권', 'https://finance.naver.com/'], ['네이버 증권(모바일)', 'https://m.stock.naver.com/'], ['한국거래소 KRX', 'https://data.krx.co.kr/']],
  stockUS: [['네이버 해외증시', 'https://m.stock.naver.com/worldstock/'], ['인베스팅닷컴', 'https://kr.investing.com/'], ['TradingView', 'https://kr.tradingview.com/']],
  coin: [['업비트', 'https://upbit.com/exchange'], ['빗썸', 'https://www.bithumb.com/'], ['코인마켓캡', 'https://coinmarketcap.com/ko/']],
  estate: [['네이버 부동산', 'https://new.land.naver.com/'], ['아실', 'https://asil.kr/'], ['호갱노노', 'https://hogangnono.com/'], ['KB부동산', 'https://kbland.kr/'], ['국토부 실거래가', 'https://rt.molit.go.kr/']],
  finance: [['금융상품한눈에 (금감원)', 'https://finlife.fss.or.kr/'], ['은행연합회 금리비교', 'https://portal.kfb.or.kr/'], ['카드고릴라', 'https://www.card-gorilla.com/'], ['한국은행 기준금리', 'https://www.bok.or.kr/'], ['네이버 환율·금시세', 'https://finance.naver.com/marketindex/'], ['내보험찾아줌', 'https://cont.insure.or.kr/'], ['어카운트인포(내 계좌 한눈에)', 'https://www.payinfo.or.kr/']],
  car: [['엔카 시세', 'https://www.encar.com/'], ['KB차차차', 'https://www.kbchachacha.com/'], ['자동차365', 'https://www.car365.go.kr/']],
};
const linkRow = (key, title) => `<div class="links">${title ? `<span class="links-k">${title}</span>` : ''}${LINKS[key].map(([l, u]) => `<a class="linkbtn" href="${u}" target="_blank" rel="noopener noreferrer">${esc(l)} ↗</a>`).join('')}</div>`;

// ───────── 시장 지표 (TradingView 위젯을 별도 iframe으로만 띄움: 이 앱의 데이터와 분리) ─────────
const MARKET_GROUPS = {
  미국: [['FOREXCOM:SPXUSD', 'S&P 500'], ['FOREXCOM:NSXUSD', '나스닥 100'], ['FOREXCOM:DJI', '다우']],
  코인: [['UPBIT:BTCKRW', '비트코인(원)'], ['UPBIT:ETHKRW', '이더리움(원)'], ['UPBIT:XRPKRW', '리플(원)']],
  환율: [['FX_IDC:USDKRW', '원/달러'], ['FX_IDC:JPYKRW', '원/엔'], ['FX_IDC:EURKRW', '원/유로']],
  원자재: [['TVC:USOIL', 'WTI 원유'], ['TVC:GOLD', '금(온스)'], ['TVC:SILVER', '은']],
  금리: [['TVC:KR10Y', '한국 국채 10년'], ['TVC:KR03Y', '한국 국채 3년'], ['TVC:US10Y', '미국 국채 10년']],
};
function tvQuotes(groups, height = 420) {
  const dark = isDark();
  const cfg = { width: '100%', height, symbolsGroups: groups.map((g) => ({ name: g, symbols: MARKET_GROUPS[g].map(([s, d]) => ({ name: s, displayName: d })) })), showSymbolLogo: true, isTransparent: true, colorTheme: dark ? 'dark' : 'light', locale: 'kr' };
  const src = `https://s.tradingview.com/embed-widget/market-quotes/?locale=kr#${encodeURIComponent(JSON.stringify(cfg))}`;
  return `<iframe class="tv" title="시장 지표" src="${src}" style="height:${height}px" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups"></iframe>`;
}
function marketCard(groups, title, height) {
  return `<section class="card"><h2>${title} <span class="muted small">TradingView 제공 · 지연 시세일 수 있음</span></h2>
    ${navigator.onLine === false ? '<p class="muted">오프라인이라 시세를 불러올 수 없습니다.</p>' : tvQuotes(groups, height)}
    <p class="muted small">TradingView 무료 위젯은 한국거래소(KRX) 지수를 제공하지 않아 국내 지수는 위쪽 카드(일봉 종가)로 봅니다.</p></section>`;
}

// ───────── 홈 ─────────
function viewHomeTab(main, months) {
  viewAsset(main, months, { home: true });
}
function viewHomeNoSnap(main, months) {
  main.innerHTML = `<header class="page-head"><h1>우리 자산 현황</h1></header>
  <section class="card"><h2>자산 데이터가 아직 없습니다</h2><p class="muted">뱅크샐러드 내보내기 파일을 넣으면 전체 자산 현황·구성·추이가 이 화면에 나옵니다. 지금은 가계부(현금·소비)만 볼 수 있습니다.</p>
  <div class="row"><button class="primary" id="go-data">데이터 넣기</button>${months.length ? '<button id="go-cash">현금·소비 보기</button>' : ''}</div></section>`;
  $('#go-data').onclick = () => go('data');
  if ($('#go-cash')) $('#go-cash').onclick = () => go('cash');
}
function homeCards(snap, sum) {
  const st = S.store;
  const full = snapshotSummary(snap, st.bsConfig);
  const flow = monthlyCashflow(st.transactions, st.flags);
  const cur = flow.at(-1);
  const loans = snap.loans || [];
  const next = loans.filter((l) => l.maturity && dday(l.maturity) >= 0).sort((a, b) => a.maturity.localeCompare(b.maturity))[0];
  const props = estateProps();
  const cars = full.items.filter((i) => i.side === 'asset' && i.group === '차량·동산' && !i.excluded);
  const card = (k, title, val, sub, extra = '') => { const t = TABS.find((x) => x.k === k); return `<button class="cat-card" data-go="${k}" style="--tc:${t.c}"><span class="cc-k">${title}</span><span class="cc-v">${val}</span><span class="cc-s">${sub}</span>${extra}</button>`; };
  return `<section class="cat-cards">
    ${card('cash', '현금·저축', `${man(full.groups.현금성 + full.groups.저축)}원`, cur ? `${monthLabel(cur.month)} 저축률 ${pct(cur.savingRate)}` : '가계부 없음')}
    ${card('invest', '투자', `${man(full.groups.투자 + full.groups.연금)}원`, `주식 ${signPct(full.invest.pct)} · 손익 ${signMan(full.invest.gain)}`)}
    ${card('estate', '부동산', `${man(full.groups.부동산)}원`, `보유 ${props.filter((p) => !['임차 보증금', '매도 완료'].includes(p.role)).length}${props.some((p) => p.joint) ? '(공동명의)' : ''} · 거주 보증금 ${props.filter((p) => p.role === '임차 보증금').length}`)}
    ${card('finance', '대출·금융', `${man(full.debt)}원`, next ? `${esc(next.name.slice(0, 10))} D-${dday(next.maturity)}` : `대출 ${loans.length}건`)}
    ${card('etc', '기타 자산', `${man(full.groups['차량·동산'] + full.groups.보험 + full.groups.기타)}원`, cars.length ? esc(cars[0].name.slice(0, 16)) : '차량·보험 등')}
  </section>`;
}
function homeBottom() {
  const st = S.store;
  const flow = monthlyCashflow(st.transactions, st.flags);
  const hr = periodRange('home', assetMonths(), { def: 'all' });
  const inR = hr.from ? flow.filter((x) => x.month >= hr.from && x.month <= hr.to) : [];
  const f12 = inR.length ? inR : flow.slice(-12);
  const issues = findIssues();
  const lv = { high: '긴급', warn: '주의', info: '참고' };
  return `<div class="grid2">
    ${f12.length ? `<section class="card"><h2>수입·지출 <span class="muted small">${inR.length ? `선택 기간 ${ym(f12[0].month)}~${ym(f12.at(-1).month)}` : '최근 12개월'} · 편한가계부</span></h2>
      ${(() => { const B = bucketsOf(f12.map((x) => x.month), hr.unit || 'm'); const sm = (b, k) => f12.filter((x) => b.months.includes(x.month)).reduce((a, x) => a + x[k], 0); return comboChart({ labels: B.map((b) => b.label), bars: [{ name: '수입', values: B.map((b) => sm(b, 'income')), color: 'var(--c-income)' }, { name: '지출', values: B.map((b) => sm(b, 'expense')), color: 'var(--c-expense)' }], lines: [{ name: '저축', values: B.map((b) => sm(b, 'saving')), color: 'var(--brand)' }], barAxis: 'left', height: 240, compact: true }); })()}
      <button class="link" data-go2="cash">현금·소비에서 자세히 →</button></section>` : ''}
    <section class="card"><h2>점검 결과 <span class="muted small">${issues.length}건</span></h2>
      ${issues.length ? `<ul class="issues">${issues.slice(0, 5).map((i) => `<li class="iss ${i.level}"><span class="iss-lv">${lv[i.level]}</span><div><b>${esc(i.title)}</b></div></li>`).join('')}</ul>` : '<p class="muted">눈에 띄는 문제가 없습니다.</p>'}
      <button class="link" data-go2="check">점검·전략에서 자세히 →</button></section>
  </div>`;
}
function bindHome() {
  const m = $('#main');
  m.querySelectorAll('[data-go]').forEach((b) => { if (b.closest('.cat-cards')) b.onclick = () => go(b.dataset.go); });
  m.querySelectorAll('[data-go2]').forEach((b) => { b.onclick = () => go(b.dataset.go2); });
}

// ───────── 현금·소비 ─────────
function viewCash(main, months) {
  const { cur, el } = tabShell(main, 'cash', '현금·소비', [['flow', '현금흐름'], ['spend', '소비 분석'], ['tx', '거래 내역'], ['acc', '계좌 잔액']]);
  if (cur !== 'acc' && !months.length) { el.innerHTML = '<section class="card"><p class="muted">편한가계부 데이터를 넣으면 볼 수 있습니다.</p></section>'; return; }
  if (cur === 'flow') viewCashFlow(el, months);
  else if (cur === 'spend') viewSpendP(el, months);
  else if (cur === 'tx') viewTx(el, months);
  else cashAccounts(el);
}
function cashAccounts(el) {
  const list = snapSummaries();
  if (!list.length) { el.innerHTML = '<section class="card"><p class="muted">뱅크샐러드 파일을 넣으면 계좌별 잔액이 나옵니다.</p></section>'; return; }
  const { snap, sum } = list.at(-1);
  const items = sum.items.filter((i) => i.side === 'asset' && ['현금성', '저축'].includes(i.group) && !i.excluded);
  const nonzero = items.filter((i) => Math.round(i.amount) !== 0).sort((a, b) => b.value - a.value);
  const zero = items.length - nonzero.length;
  const by = (g) => nonzero.filter((i) => i.bsGroup === g || (!i.bsGroup && i.group === g));
  const groups = [...new Set(nonzero.map((i) => i.bsGroup || i.group))];
  const total = nonzero.reduce((s, i) => s + i.value, 0);
  const fs = flowStats();
  el.innerHTML = `
  <p class="muted small">뱅크샐러드 ${esc(fmtDateTime(snap.exportedAt))} 기준 · 현금성·저축 계좌</p>
  <section class="kpis three">
    <div class="kpi hero"><div class="k-label">현금·저축 합계</div><div class="k-val">${man(total)}원</div><span class="delta">${nonzero.length}개 계좌${zero ? ` · 0원 계좌 ${zero}개 숨김` : ''}</span></div>
    <div class="kpi"><div class="k-label">월평균 지출 대비</div><div class="k-val ${fs.expense && total / fs.expense < 3 ? 'warn' : ''}">${fs.expense ? `${(total / fs.expense).toFixed(1)}개월분` : '-'}</div><span class="delta">비상금 기준 3~6개월</span></div>
    <div class="kpi"><div class="k-label">월평균 저축 (수입−지출)</div><div class="k-val">${man(fs.saving)}원</div><span class="delta">최근 ${fs.months}개월</span></div>
  </section>
  <div class="grid2">
    <section class="card"><h2>계좌별 잔액</h2>${hbars(nonzero.slice(0, 15).map((i) => ({ name: i.name, amount: i.value })), { total })}</section>
    <section class="card flush"><div class="pad"><h2>구분별</h2></div><div class="scroll"><table class="tbl num"><tbody>${groups.map((g) => `<tr class="sel"><td><b>${esc(g)}</b></td><td><b>${won(by(g).reduce((s, i) => s + i.value, 0))}</b></td></tr>${by(g).map((i) => `<tr><td>${esc(i.name)}</td><td>${won(i.value)}</td></tr>`).join('')}`).join('')}</tbody></table></div></section>
  </div>
  ${restoreCardHtml()}
  ${linkRow('finance', '금리 높은 예적금 찾기')}`;
}

// ───────── 투자 ─────────
function viewInvestTab(main, months) {
  const { cur, el } = tabShell(main, 'invest', '투자', [['sum', '투자 요약'], ['anal', '현황 분석'], ['trade', '매매 이력'], ['market', '시장 지표'], ['hold', '보유·구성(뱅샐)'], ['broker', '증권사 실적'], ['perf', '성과 지표(뱅샐)']]);
  main.classList.add('krc');
  if (cur === 'sum' || cur === 'anal' || cur === 'trade' || cur === 'market') IV.mount(el, { sum: 'sum', anal: 'anal', trade: 'trade', market: 'mkt' }[cur]);
  else if (cur === 'broker') viewBroker(el);
  else if (cur === 'hold') { viewInvest(el, months); el.insertAdjacentHTML('beforeend', `${linkRow('stockKR', '국내')}${linkRow('stockUS', '해외')}${linkRow('coin', '코인')}`); }
  else { el.innerHTML = '<div id="inv-trend"></div><div id="inv-bs"></div>'; investTrend($('#inv-trend')); viewInvestSummary($('#inv-bs'), months, { bangsal: true }); }
}
/** 투자 평가액·원금 시계열: 자산현황 시트(과거) + 뱅샐 스냅샷(매달) */
function investSeries() {
  const st = S.store, pts = new Map();
  if (st.valuations.length) {
    const perf = performance(st.valuations, st.transactions);
    const dates = [...new Set(perf.rows.map((r) => r.date))].sort();
    for (const d of dates) {
      const rows = perf.rows.filter((r) => r.date === d && !r.detail && (r.group === '주식' || r.group === '가상자산'));
      const ok = rows.filter((r) => r.principal > 0);
      if (!rows.length) continue;
      const v = rows.reduce((s, r) => s + r.valuation, 0);
      pts.set(d.slice(0, 7), { label: d.slice(0, 7), value: v, stock: v, principal: ok.length === rows.length ? ok.reduce((s, r) => s + r.principal, 0) : null, src: '시트' });
    }
  }
  for (const { sum } of snapSummaries()) {
    const cash = sum.items.filter((i) => i.kind === '예수금' && !i.excluded).reduce((s, i) => s + i.value, 0);
    pts.set(sum.month, { label: sum.month, value: sum.invest.value + cash, stock: sum.invest.value, cash, principal: sum.invest.principal + cash, src: '뱅샐' });
  }
  return [...pts.values()].sort((a, b) => a.label.localeCompare(b.label));
}
const STYLES = { trade: '국내 단타·중장기 혼합', long: '해외 개별·ETF 장기투자', mix: '혼합' };
function investTrend(el) {
  const st = S.store;
  const serAll = investSeries();
  const r = periodRange('invest', serAll.map((p) => p.label), { def: 'all' });
  const pw = r.empty ? { pts: [] } : pointWindow(serAll, r, (p) => p.label);
  const ser = pw.pts;
  const list = snapSummaries();
  const H = list.at(-1)?.snap.holdings || [];
  const style = st.settings.investStyle || (st.meta.owner === 'LaLa' ? 'long' : 'trade');
  const lastP = ser.at(-1), firstP = ser[0];
  const ret = (p) => (p?.principal ? (p.value / p.principal - 1) * 100 : null);
  const rets = ser.map(ret);
  // 우상향 지표
  const withRet = ser.filter((p) => p.principal);
  let peak = -Infinity, mdd = 0;
  for (const p of withRet) { const r = p.value / p.principal; peak = Math.max(peak, r); mdd = Math.min(mdd, (r / peak - 1) * 100); }
  const ups = ser.slice(1).filter((p, i) => ret(p) != null && ret(ser[i]) != null && ret(p) > ret(ser[i])).length;
  const months = firstP && lastP ? (Date.parse(lastP.label + '-01') - Date.parse(firstP.label + '-01')) / (864e5 * 30.44) : 0;
  // 종목 단위 진단
  const win = H.filter((h) => h.value > h.principal), lose = H.filter((h) => h.value < h.principal);
  const avgW = win.length ? win.reduce((s, h) => s + h.returnPct, 0) / win.length : 0;
  const avgL = lose.length ? lose.reduce((s, h) => s + h.returnPct, 0) / lose.length : 0;
  const deep = H.filter((h) => h.returnPct != null && h.returnPct <= -30);
  const tot = H.reduce((s, h) => s + h.value, 0) || 1;
  const top5 = [...H].sort((a, b) => b.value - a.value).slice(0, 5).reduce((s, h) => s + h.value, 0) / tot * 100;
  const obs = [];
  if (H.length) {
    if (win.length / H.length < 0.4) obs.push(['warn', `수익 중인 종목이 ${win.length}/${H.length}개(${pct((win.length / H.length) * 100)})뿐입니다.`, '매수 기준·종목 선정 방식을 점검해 볼 만합니다.']);
    if (avgL && Math.abs(avgL) > avgW) obs.push(['warn', `손실 종목 평균 ${signPct(avgL)} vs 수익 종목 평균 ${signPct(avgW)}`, '손실은 길게, 수익은 짧게 가져가는 패턴일 수 있습니다. 손절·익절 기준을 정해 두면 좋습니다.']);
    if (deep.length) obs.push(['info', `-30% 이하 종목 ${deep.length}개 · 평가 ${man(deep.reduce((s, h) => s + h.value, 0))}원`, '회복을 기다릴지, 정리해 다른 곳에 쓸지 종목별로 판단해 보세요.']);
    if (H.length > 40) obs.push(['info', `보유 종목 ${H.length}개`, `종목이 많으면 관리가 어렵습니다. ${style === 'long' ? 'ETF로 묶어 단순화하는 방법이 있습니다.' : '단타 종목과 중장기 종목 계좌를 나눠 보면 성과 구분이 쉬워집니다.'}`]);
    if (top5 > 60) obs.push(['info', `상위 5종목 비중 ${pct(top5)}`, '소수 종목에 집중되어 있어 변동성이 큽니다.']);
  }
  if (withRet.length >= 3 && ret(lastP) != null) obs.push([ret(lastP) >= ret(firstP) ? 'ok' : 'warn', `기간 수익률 흐름: ${signPct(ret(firstP))} → ${signPct(ret(lastP))}`, ret(lastP) >= ret(firstP) ? '기간 동안 원금 대비 수익률이 올라가는 우상향입니다.' : '원금 대비 수익률이 기간 동안 내려왔습니다. 방식 점검이 필요한지 살펴보세요.']);
  const deposit = lastP?.principal && months > 0 ? lastP.principal * (Math.pow(1.03, months / 12) - 1) : null;
  el.innerHTML = `${r.empty ? '' : periodBar(r, { units: false, what: '투자 평가 기록' })}
  <div class="row between mb"><p class="muted small">투자 스타일에 맞춰 보여줄 지표를 고릅니다. 기간 시작 직전 기록부터 비교합니다.</p>
    <label class="inline-label">투자 스타일 <select id="inv-style">${Object.entries(STYLES).map(([k, l]) => `<option value="${k}" ${k === style ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
  <section class="kpis">
    <div class="kpi hero"><div class="k-label">현재 평가 (예수금 포함)</div><div class="k-val">${lastP ? man(lastP.value) : '-'}원</div><span class="delta">${lastP ? `${lastP.label} 기준` : ''}</span></div>
    <div class="kpi"><div class="k-label">투자원금</div><div class="k-val">${lastP?.principal ? man(lastP.principal) : '-'}원</div><span class="delta">${ser.length}개 시점 기록</span></div>
    <div class="kpi"><div class="k-label">원금 대비</div><div class="k-val ${ret(lastP) < 0 ? 'neg' : 'pos'}">${signPct(ret(lastP), 2)}</div><span class="delta">${lastP?.principal ? `${signMan(lastP.value - lastP.principal)}원` : ''}</span></div>
    <div class="kpi"><div class="k-label">${style === 'long' ? '최고점 대비 최대 하락' : '수익 종목 비율'}</div><div class="k-val">${style === 'long' ? (withRet.length > 1 ? pct(mdd) : '-') : H.length ? pct((win.length / H.length) * 100) : '-'}</div><span class="delta">${style === 'long' ? `상승한 시점 ${ups}/${Math.max(0, ser.length - 1)}` : `손익비 ${avgL ? (avgW / Math.abs(avgL)).toFixed(2) : '-'}`}</span></div>
  </section>
  <section class="card"><h2>${style === 'long' ? '얼마나 우상향하고 있나' : '원금 대비 수익률 추이'} <span class="muted small">평가액·원금 그래프는 '요약'에 있습니다</span></h2>
    ${withRet.length > 1 ? lineChart({ labels: ser.map((p) => p.label.slice(2).replace('-', '.')), series: [{ name: '수익률(%)', values: rets.map((r) => (r == null ? null : Math.round(r * 10) / 10)), color: 'var(--c-accent)' }], money: false, height: 200 })
      : `<p class="muted">기록된 시점이 ${ser.length}개라 추이는 다음 달부터 그려집니다. 매달 뱅샐 파일이 쌓이면 원금 대비 수익률이 어떻게 변하는지 보입니다.${st.valuations.length ? '' : ' 과거 기록이 있다면 설정 → 데이터에서 자산현황 시트를 넣으면 과거 추이도 그려집니다.'}</p>`}
  </section>
  <section class="card"><h2>투자 방식 점검 <span class="muted small">참고용 관찰 · 투자 권유가 아닙니다</span></h2>
    ${obs.length ? `<ul class="issues">${obs.map(([lv, t, d]) => `<li class="iss ${lv === 'ok' ? 'info' : lv}"><span class="iss-lv">${lv === 'ok' ? '좋음' : lv === 'warn' ? '주의' : '참고'}</span><div><b>${esc(t)}</b><div class="muted small">${esc(d)}</div></div></li>`).join('')}</ul>` : '<p class="muted">데이터가 쌓이면 관찰 결과가 나옵니다.</p>'}
    ${deposit != null ? `<p class="note mt-s">같은 원금을 연 3% 예금에 두었다면 이 기간(약 ${Math.round(months)}개월) 이자는 약 <b>${man(deposit)}원</b>입니다. 현재 평가손익 ${signMan(lastP.value - lastP.principal)}원과 비교해 보세요.</p>` : ''}
  </section>`;
  $('#inv-style').onchange = async (e) => { st.settings.investStyle = e.target.value; await persist(); renderApp(); };
}

// ───────── 부동산 사이트 연결: 단지명·주소로 찾기 + 사이트별 단지 페이지 저장 ─────────
const SITES = [
  { k: 'naver', l: '네이버 부동산', rx: /land\.naver\.com|naver\.me|fin\.land\.naver/ },
  { k: 'asil', l: '아실', rx: /asil\.kr/ },
  { k: 'hogang', l: '호갱노노', rx: /hogangnono\.com/ },
  { k: 'kb', l: 'KB부동산', rx: /kbland\.kr|kbstar\.com/ },
  { k: 'etc', l: '기타', rx: /./ },
];
const siteOf = (url) => SITES.find((x) => x.rx.test(url))?.k || 'etc';
const searchName = (p) => (p.searchName || p.name || '').replace(/\d+(\.\d+)?\s*(㎡|m2|m²|평)/gi, '').trim();
function propLinks(p) {
  const links = { ...(p.links || {}) };
  if (p.link && !Object.values(links).includes(p.link)) links[siteOf(p.link)] ||= p.link; // 예전 한 칸 저장값
  return links;
}
/** 저장된 단지 페이지가 있으면 바로 열고, 없으면 단지명으로 찾기(검색 결과에서 단지를 고르면 됨) */
function propSiteButtons(p) {
  const q = searchName(p), addr = (p.address || '').trim();
  const L = propLinks(p);
  const enc = encodeURIComponent;
  const find = {
    naver: `https://search.naver.com/search.naver?query=${enc(`${q} 부동산 시세`)}`,
    asil: `https://www.google.com/search?q=${enc(`site:asil.kr ${q}`)}`,
    hogang: `https://www.google.com/search?q=${enc(`site:hogangnono.com ${q}`)}`,
    kb: `https://www.google.com/search?q=${enc(`site:kbland.kr ${q}`)}`,
  };
  const btn = (k, l) => (L[k] ? `<a class="linkbtn saved" href="${esc(L[k])}" target="_blank" rel="noopener noreferrer">${l} ↗</a>` : `<a class="linkbtn find" href="${esc(find[k])}" target="_blank" rel="noopener noreferrer" title="'${esc(q)}'(으)로 찾기">${l}에서 찾기 ↗</a>`);
  return `<div class="links">
    ${btn('naver', '네이버 부동산')}${btn('asil', '아실')}${btn('hogang', '호갱노노')}${btn('kb', 'KB부동산')}
    ${L.etc ? `<a class="linkbtn saved" href="${esc(L.etc)}" target="_blank" rel="noopener noreferrer">저장한 페이지 ↗</a>` : ''}
    <a class="linkbtn" href="https://map.naver.com/p/search/${enc(addr || q)}" target="_blank" rel="noopener noreferrer">네이버 지도 ↗</a>
    <a class="linkbtn" href="https://rt.molit.go.kr/" target="_blank" rel="noopener noreferrer">국토부 실거래가 ↗</a>
  </div>`;
}

// ───────── 부동산 ─────────
function estateProps() {
  const st = S.store;
  st.estate ||= { props: [], events: [] };
  const list = snapSummaries();
  const last = list.at(-1);
  const reItems = last ? last.sum.items.filter((i) => i.side === 'asset' && i.group === '부동산') : [];
  // 뱅샐 부동산 항목을 기본 카드로 (사용자가 입력한 정보와 이름으로 연결)
  const props = st.estate.props.map((p) => ({ ...p }));
  for (const it of reItems) if (!props.some((p) => p.bsName === it.name)) props.push({ id: hashId(it.name), name: it.name, bsName: it.name, role: /월세|전세|보증금/.test(it.name) ? '임차 보증금' : '보유', auto: true });
  return props.map((p) => {
    const hist = list.map(({ sum }) => ({ m: sum.month, v: sum.items.find((i) => i.name === p.bsName && i.group === '부동산')?.amount })).filter((x) => x.v != null);
    const value = hist.at(-1)?.v ?? (p.sellPrice || null);
    return { ...p, value, hist, joint: !!p.myShare && p.myShare < 100 };
  });
}
function viewEstate(main) {
  const st = S.store;
  const { cur, el } = tabShell(main, 'estate', '부동산', [['props', '보유 현황'], ['auto', '실거래 시세'], ['board', '시세 현황판'], ['history', '거래 이력'], ['links', '시세 바로가기']]);
  if (cur === 'auto') return viewEstateAuto(el);
  if (cur === 'board') return viewEstateBoard(el);
  const props = estateProps();
  const own = props.filter((p) => !['매도 완료', '임차 보증금', '거주 종료'].includes(p.role));
  const lease = props.filter((p) => p.role === '임차 보증금');
  const sold = props.filter((p) => p.role === '매도 완료');
  const pastLease = props.filter((p) => p.role === '거주 종료');
  if (cur === 'links') {
    el.innerHTML = `<section class="card"><h2>시세·실거래가 확인</h2>${linkRow('estate')}
      ${props.filter((p) => !['매도 완료', '거주 종료'].includes(p.role)).map((p) => `<h3 class="mt">${esc(p.name)}</h3>${propSiteButtons(p)}`).join('')}
      <p class="muted small">'○○에서 찾기'는 단지명으로 검색한 결과를 엽니다. 결과에서 단지를 열고 그 주소를 카드의 '정보 입력 → 단지 페이지 주소'에 붙여 넣으면, 다음부터는 그 사이트 버튼이 단지 페이지로 바로 열립니다.</p></section>`;
    return;
  }
  if (cur === 'history') {
    const ev = [...(st.estate?.events || [])].sort((a, b) => b.date.localeCompare(a.date));  // 최근 일이 맨 위
    el.innerHTML = `
    <section class="card"><h2>부동산 거래 이력</h2>
      ${ev.length ? `<ol class="timeline">${ev.map((e, i) => `<li><span class="tl-d">${esc(e.date)}</span><div><b>${esc(e.prop)}</b> · ${esc(e.kind)}${e.amount ? ` · ${won(e.amount)}` : ''}${e.memo ? `<div class="muted small">${esc(e.memo)}</div>` : ''}</div>${Sync.viewOnly() ? '' : `<button class="link danger" data-del-ev="${i}">삭제</button>`}</li>`).join('')}</ol>`
        : '<p class="muted">아직 기록이 없습니다. 분양 계약·잔금·매수·매도·전세 계약·갱신 같은 일을 날짜 순으로 넣으면 부동산 투자 흐름이 정리됩니다.</p>'}
      ${Sync.viewOnly() ? '' : `<details class="mt" ${ev.length ? '' : 'open'}><summary>표로 한 번에 넣기 (엑셀·문서 표 붙여넣기)</summary>
        <p class="muted small">열 순서: (번호) 날짜 / 부동산 / 구분 / 금액 / 메모. 엑셀이나 문서의 표를 복사해 그대로 붙여 넣으면 됩니다. 같은 날짜·부동산·구분이 이미 있으면 건너뜁니다.</p>
        <textarea id="ev-bulk" rows="7" placeholder="2024-09-05	과천 ○○ 84㎡	매수	1000000000	5:5 공동명의"></textarea>
        <div class="row mt-s"><button class="primary" id="ev-bulk-add">붙여넣은 이력 추가</button></div></details>
        ${ev.length ? '<div class="row mt-s"><button id="ev-fill">이력으로 부동산 카드 채우기</button><span class="muted small">매입가·매도가·받은 보증금·거주 보증금·공동명의 지분을 이력에서 가져옵니다.</span></div>' : ''}
        <form id="ev-form" class="inline-form mt">
        <label>날짜<input name="date" type="date" required></label>
        <label>부동산<input name="prop" required list="prop-names" placeholder="예: ○○아파트 84㎡"><datalist id="prop-names">${props.map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist></label>
        <label>구분<select name="kind">${['분양 계약', '중도금', '잔금·입주', '매수', '매도', '전세 계약', '전세 갱신·증액', '월세 계약', '대출 실행', '대출 상환', '기타'].map((k) => `<option>${k}</option>`).join('')}</select></label>
        <label>금액(원)<input name="amount" inputmode="numeric"></label>
        <label>메모<input name="memo"></label><button>추가</button></form>`}
    </section>
    ${sold.length ? `<section class="card"><h2>매도 완료 부동산 실현 손익</h2><table class="tbl num"><thead><tr><th>부동산</th><th>매입가</th><th>매도가</th><th>차익</th><th>보유</th></tr></thead><tbody>${sold.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.buyPrice ? man(p.buyPrice) : '-'}</td><td>${p.sellPrice ? man(p.sellPrice) : '-'}</td><td class="${(p.sellPrice || 0) - (p.buyPrice || 0) - (p.buyCost || 0) < 0 ? 'neg' : 'pos'}">${p.buyPrice && p.sellPrice ? signMan(p.sellPrice - p.buyPrice - (p.buyCost || 0)) : '-'}</td><td>${p.buyDate && p.sellDate ? `${((Date.parse(p.sellDate) - Date.parse(p.buyDate)) / 864e5 / 365.25).toFixed(1)}년` : '-'}</td></tr>`).join('')}</tbody></table></section>` : ''}`;
    if ($('#ev-bulk-add')) $('#ev-bulk-add').onclick = async () => {
      const { rows, skipped } = parseEstateEvents($('#ev-bulk').value);
      if (!rows.length) return toast('읽을 수 있는 행이 없습니다. 날짜(YYYY-MM-DD)로 시작하는지 확인하세요.', 'error');
      const key = (e) => `${e.date}␟${propKey2(e.prop)}␟${e.kind}`;
      const have = new Set(st.estate.events.map(key));
      const add = rows.filter((r) => !have.has(key(r)));
      st.estate.events.push(...add);
      await persist();
      toast(`이력 ${add.length}건 추가${rows.length - add.length ? ` · 중복 ${rows.length - add.length}건 건너뜀` : ''}${skipped.length ? ` · 읽지 못한 줄 ${skipped.length}` : ''}`, 'ok');
      renderApp();
    };
    if ($('#ev-fill')) $('#ev-fill').onclick = async () => {
      const derived = estateFromEvents(st.estate.events);
      const cur = estateProps();
      let n = 0;
      for (const d of derived) {
        const hit = cur.find((p) => samePlace(p.name, d.name) || samePlace(p.bsName || '', d.name));
        const base = hit ? { ...hit } : { id: 'p' + hashId(d.name), name: d.name };
        delete base.hist; delete base.value; delete base.joint; delete base.auto;
        const role = d.role === '거주 종료' ? '매도 완료' : d.role;
        if (hit?.auto) base.name = d.name;
        const merged = { ...base, role: hit?.role && hit.role !== '보유' && d.role === '보유' ? hit.role : role,
          buyDate: d.buyDate || base.buyDate || null, buyPrice: d.buyPrice || base.buyPrice || null,
          sellDate: d.sellDate || base.sellDate || null, sellPrice: d.sellPrice || base.sellPrice || null,
          tenantDeposit: d.tenantDeposit || base.tenantDeposit || null, myShare: d.myShare || base.myShare || 100, leaseDeposit: d.leaseDeposit || base.leaseDeposit || null,
          memo: base.memo || (d.role === '거주 종료' ? `거주 전세 ${man(d.leaseDeposit)}원 (종료)` : d.leaseDeposit ? `거주 보증금 ${man(d.leaseDeposit)}원` : '') };
        if (d.role === '거주 종료') { merged.role = '거주 종료'; merged.sellPrice = null; }
        const i = st.estate.props.findIndex((p) => p.id === merged.id);
        if (i >= 0) st.estate.props[i] = merged; else st.estate.props.push(merged);
        n++;
      }
      await persist();
      toast(`부동산 ${n}건을 이력으로 채웠습니다. 보유 현황에서 확인하세요.`, 'ok');
      S.ui.sub.estate = 'props'; renderApp();
    };
    const f = $('#ev-form');
    if (f) f.onsubmit = async (e) => { e.preventDefault(); st.estate.events.push({ date: f.date.value, prop: f.prop.value.trim(), kind: f.kind.value, amount: Number(String(f.amount.value).replace(/[,\s원]/g, '')) || 0, memo: f.memo.value.trim() }); await persist(); renderApp(); };
    el.onclick = async (e) => { const i = e.target.dataset?.delEv; if (i == null) return; const sorted = [...st.estate.events].sort((a, b) => b.date.localeCompare(a.date)); st.estate.events = st.estate.events.filter((x) => x !== sorted[+i]); await persist(); renderApp(); };
    return;
  }
  const totalV = own.reduce((s, p) => s + (p.value || 0), 0);
  const mine = own.reduce((s, p) => s + (p.value || 0) * ((p.myShare || 100) / 100), 0);
  const deposits = own.reduce((s, p) => s + (p.tenantDeposit || 0), 0);
  const leaseV = lease.reduce((s, p) => s + (p.value || 0), 0);
  const card = (p) => {
    const endV = p.role === '매도 완료' ? p.sellPrice : p.value;
    const gain = p.buyPrice && endV ? endV - p.buyPrice - (p.buyCost || 0) : null;
    const yrs = p.buyDate ? ((p.role === '매도 완료' && p.sellDate ? Date.parse(p.sellDate) : Date.now()) - Date.parse(p.buyDate)) / 864e5 / 365.25 : null;
    const cagr = gain != null && yrs > 0.5 ? (Math.pow(endV / (p.buyPrice + (p.buyCost || 0)), 1 / yrs) - 1) * 100 : null;
    const equity = p.value != null ? p.value - (p.tenantDeposit || 0) : null;
    const isLease = p.role === '임차 보증금' || p.role === '거주 종료';
    return `<article class="card estate">
      <div class="row between"><h2>${esc(p.name)}</h2><div class="row">${p.joint ? `<span class="pill on">공동명의 · 내 지분 ${p.myShare}%</span>` : ''}<span class="pill">${esc(p.role || '보유')}</span></div></div>
      ${isLease ? `<div class="est-grid"><div><span class="k">내가 낸 보증금</span><b>${(p.value ?? p.leaseDeposit) != null ? `${man(p.value ?? p.leaseDeposit)}원` : '-'}</b><span class="muted small">${p.role === '거주 종료' ? '계약 종료 · 돌려받음' : p.value != null ? '뱅샐 기준 · 돌려받을 돈' : '이력 기준'}</span></div>${(p.events || []).length ? '' : ''}</div>`
      : p.role === '매도 완료' ? `<div class="est-grid">
        <div><span class="k">매도가</span><b>${p.sellPrice ? `${man(p.sellPrice)}원` : '-'}</b><span class="muted small">${p.sellDate || ''}</span></div>
        <div><span class="k">매입가${p.buyCost ? '+부대비용' : ''}</span><b>${p.buyPrice ? `${man(p.buyPrice + (p.buyCost || 0))}원` : '입력 필요'}</b><span class="muted small">${p.buyDate || ''}</span></div>
        <div><span class="k">실현 차익</span><b class="${gain < 0 ? 'neg' : 'pos'}">${gain != null ? `${signMan(gain)}원` : '-'}</b><span class="muted small">${cagr != null ? `연 ${signPct(cagr)}` : ''}</span></div>
        <div><span class="k">보유 기간</span><b>${p.buyDate && p.sellDate ? `${((Date.parse(p.sellDate) - Date.parse(p.buyDate)) / 864e5 / 365.25).toFixed(1)}년` : '-'}</b></div>
      </div>` : `<div class="est-grid">
        <div><span class="k">현재 시세</span><b>${p.value != null ? `${man(p.value)}원` : '-'}</b><span class="muted small">${p.hist.length ? `뱅샐 ${p.hist.at(-1).m}` : ''}</span></div>
        <div><span class="k">매입가${p.buyCost ? '+부대비용' : ''}</span><b>${p.buyPrice ? `${man(p.buyPrice + (p.buyCost || 0))}원` : '입력 필요'}</b><span class="muted small">${p.buyDate ? `${p.buyDate} · ${yrs.toFixed(1)}년 보유` : ''}</span></div>
        <div><span class="k">평가차익</span><b class="${gain < 0 ? 'neg' : 'pos'}">${gain != null ? `${signMan(gain)}원` : '-'}</b><span class="muted small">${cagr != null ? `연 ${signPct(cagr)}` : ''}</span></div>
        <div><span class="k">받은 보증금</span><b>${p.tenantDeposit ? `${man(p.tenantDeposit)}원` : '-'}</b><span class="muted small">${equity != null && p.tenantDeposit ? `시세−보증금 ${man(equity)} · 순자산에 부채로 반영` : '입력하면 순자산에 부채로 반영'}</span></div>
      </div>`}
      ${p.joint && p.value ? `<p class="muted small">공동명의 기준 내 지분 환산: 시세 ${man(p.value * p.myShare / 100)}원${p.tenantDeposit ? ` · 보증금 ${man(p.tenantDeposit * p.myShare / 100)}원` : ''}. 순자산은 전체 금액 기준으로 계산합니다.</p>` : ''}
      ${p.hist.length > 1 ? lineChart({ labels: p.hist.map((h) => h.m.slice(2).replace('-', '.')), series: [{ name: '시세', values: p.hist.map((h) => h.v), color: '#8a6fb0', area: true }], height: 160 }) : ''}
      ${p.role === '매도 완료' || p.role === '거주 종료' ? '' : propSiteButtons(p)}
      ${p.memo ? `<p class="muted small">${esc(p.memo)}</p>` : ''}
      ${Sync.viewOnly() ? '' : `<details class="mt-s"><summary>정보 입력·수정</summary><form class="est-form inline-form" data-id="${esc(p.id)}">
        <input type="hidden" name="bsName" value="${esc(p.bsName || '')}">
        <label>이름<input name="name" value="${esc(p.name)}"></label>
        <label>구분<select name="role">${['보유', '보유(임대 중)', '보유(거주)', '임차 보증금', '매도 완료', '거주 종료'].map((r) => `<option ${r === (p.role || '보유') ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
        <label>내 지분 %<input name="myShare" type="number" min="1" max="100" value="${p.myShare || 100}"></label>
        <label>매입(분양)일<input name="buyDate" type="date" value="${esc(p.buyDate || '')}"></label>
        <label>매입가<input name="buyPrice" inputmode="numeric" value="${p.buyPrice || ''}"></label>
        <label>취득세 등 부대비용<input name="buyCost" inputmode="numeric" value="${p.buyCost || ''}"></label>
        <label>받은 전세·월세 보증금<input name="tenantDeposit" inputmode="numeric" value="${p.tenantDeposit || ''}"></label>
        <label>매도일<input name="sellDate" type="date" value="${esc(p.sellDate || '')}"></label>
        <label>매도가<input name="sellPrice" inputmode="numeric" value="${p.sellPrice || ''}"></label>
        <label>시군구 코드(5자리)<input name="lawd" inputmode="numeric" maxlength="5" value="${esc(p.lawd || '')}" placeholder="예: 11500"></label>
        <label>실거래 단지명<input name="aptName" value="${esc(p.aptName || '')}" placeholder="실거래가 단지명 일부"></label>
        <label>전용면적 ㎡<input name="areaM2" inputmode="decimal" value="${p.areaM2 || ''}" placeholder="예: 59.97"></label>
        <label>검색용 단지명<input name="searchName" value="${esc(p.searchName || searchName(p))}" placeholder="예: ○○동 ○○아파트"></label>
        <label>주소(선택)<input name="address" value="${esc(p.address || '')}" placeholder="예: ○○시 ○○동 123"></label>
        <label class="wide">단지 페이지 주소 붙여넣기 <span class="muted small">(여러 개 가능 · 줄바꿈/공백 구분 · 사이트 자동 구분)</span><textarea name="links" rows="2" placeholder="https://new.land.naver.com/complexes/...&#10;https://hogangnono.com/apt/...">${esc(Object.values(propLinks(p)).join('\n'))}</textarea></label>
        <label>메모<input name="memo" value="${esc(p.memo || '')}"></label>
        <button class="primary">저장</button></form></details>`}
    </article>`;
  };
  el.innerHTML = `
  <section class="kpis">
    <div class="kpi hero"><div class="k-label">보유 부동산 시세 (공동명의 전체)</div><div class="k-val">${man(totalV)}원</div><span class="delta">${own.length}건</span></div>
    <div class="kpi"><div class="k-label">내 지분 환산</div><div class="k-val">${man(mine)}원</div><span class="delta">공동명의 지분 반영</span></div>
    <div class="kpi"><div class="k-label">받은 보증금 (돌려줄 돈)</div><div class="k-val neg">${man(deposits)}원</div><span class="delta">${deposits ? `시세−보증금 ${man(totalV - deposits)}` : '카드에서 입력'}</span></div>
    <div class="kpi"><div class="k-label">내가 낸 보증금 (거주)</div><div class="k-val">${man(leaseV)}원</div><span class="delta">${lease.map((p) => esc(p.name)).join(', ') || '-'}</span></div>
  </section>
  ${estateTrendHtml()}
  ${own.map(card).join('')}${lease.map(card).join('')}${sold.length || pastLease.length ? '<h2 class="sec-title">지난 부동산</h2>' : ''}${sold.map(card).join('')}${pastLease.map(card).join('')}
  ${!props.length ? '<section class="card"><p class="muted">뱅샐 파일을 넣으면 부동산 항목이 자동으로 생깁니다. 매도한 부동산은 거래 이력에 기록하세요.</p></section>' : ''}
  ${Sync.viewOnly() ? '' : '<button class="link" id="add-prop">+ 뱅샐에 없는 부동산 추가 (매도한 집 등)</button>'}
  ${linkRow('estate', '시세 확인')}`;
  const saveProp = async (obj) => {
    const i = st.estate.props.findIndex((p) => p.id === obj.id);
    if (i >= 0) st.estate.props[i] = obj; else st.estate.props.push(obj);
    await persist(); toast('부동산 정보를 저장했습니다.', 'ok'); renderApp();
  };
  el.querySelectorAll('.est-form').forEach((f) => { f.onsubmit = (e) => {
    e.preventDefault();
    const n = (k) => Number(String(f[k].value).replace(/[,\s원]/g, '')) || null;
    saveProp({ id: f.dataset.id, bsName: f.bsName.value || null, name: f.name.value.trim(), role: f.role.value, myShare: Math.min(100, Math.max(1, Number(f.myShare.value) || 100)), buyDate: f.buyDate.value || null, buyPrice: n('buyPrice'), buyCost: n('buyCost'), tenantDeposit: n('tenantDeposit'), sellDate: f.sellDate.value || null, sellPrice: n('sellPrice'), lawd: f.lawd.value.trim(), aptName: f.aptName.value.trim(), areaM2: Number(f.areaM2.value) || null, searchName: f.searchName.value.trim(), address: f.address.value.trim(), links: Object.fromEntries(f.links.value.split(/\s+/).filter((u) => /^https?:\/\//.test(u)).map((u) => [siteOf(u), u])), link: null, memo: f.memo.value.trim() });
  }; });
  if ($('#add-prop')) $('#add-prop').onclick = () => saveProp({ id: 'p' + Date.now().toString(36), name: '새 부동산', role: '매도 완료' });
}

// ───────── 금융 (대출·예적금·보험·지표) ─────────
function viewFinance(main) {
  const { cur, el } = tabShell(main, 'finance', '금융', [['loan', '대출'], ['save', '예적금·보험'], ['index', '금리·환율·금']]);
  const last = snapSummaries().at(-1);
  if (cur === 'index') {
    el.innerHTML = `${marketCards(['환율·원자재'])}<details class="card"><summary>금리 실시간 위젯 (TradingView)</summary>${marketCard(['금리'], '국채 금리', 220)}</details>${linkRow('finance', '금융 정보')}`;
    bindMarket();
    return;
  }
  if (!last) { el.innerHTML = `<section class="card"><p class="muted">뱅크샐러드 파일을 넣으면 대출·예적금·보험이 정리됩니다.</p></section>${linkRow('finance', '금융 정보')}`; return; }
  const { snap, sum } = last;
  if (cur === 'loan') {
    const loans = snap.loans || [];
    const mi = monthlyInterest(loans);
    el.innerHTML = `
    <section class="kpis three">
      <div class="kpi hero"><div class="k-label">대출 잔액 <span class="muted">· 현재</span></div><div class="k-val">${man(loans.reduce((s, l) => s + l.balance, 0))}원</div><span class="delta">${loans.length}건</span></div>
      <div class="kpi"><div class="k-label">월 이자 (추정)</div><div class="k-val neg">${won(mi)}</div><span class="delta">연 ${man(mi * 12)}원</span></div>
      <div class="kpi"><div class="k-label">가중 평균 금리</div><div class="k-val">${loans.length ? pct(loans.reduce((s, l) => s + l.balance * (l.rate || 0), 0) / Math.max(1, loans.reduce((s, l) => s + l.balance, 0))) : '-'}</div><span class="delta">잔액 기준</span></div>
    </section>
    ${financeTrendHtml()}
    <h2 class="sec-title">대출 목록 <span class="muted small">행을 누르면 상세</span></h2>
    <section class="card flush"><div class="scroll"><table class="tbl"><thead><tr><th>대출</th><th class="r">잔액</th><th class="r">금리</th><th class="r">월 이자</th><th>만기</th><th class="r">상환율</th></tr></thead>
    <tbody>${loans.map((l) => `<tr ${dAttr(`loan|${l.name}`)}><td>${esc(l.name)}<div class="muted small">${esc(l.lender)} · ${esc(l.kind)}${l.opened ? ` · ${l.opened} 실행` : ''}</div></td><td class="r nowrap">${won(l.balance)}</td><td class="r">${l.rate ?? '-'}%</td><td class="r nowrap">${won((l.balance * (l.rate || 0)) / 1200)}</td><td class="nowrap">${l.maturity || '-'} ${l.maturity ? `<span class="pill ${dday(l.maturity) <= 180 ? 'neg' : ''}">D-${dday(l.maturity)}</span>` : ''}</td><td class="r">${l.principal ? pct((1 - l.balance / l.principal) * 100) : '-'}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">대출이 없습니다.</td></tr>'}</tbody></table></div></section>
    <p class="muted small">금리를 비교해 갈아타기(대환)를 검토할 때는 아래 금리비교 사이트를 참고하세요.</p>${linkRow('finance')}`;
    return;
  }
  const saves = sum.items.filter((i) => i.side === 'asset' && (i.group === '저축' || i.group === '연금') && !i.excluded);
  const ins = snap.insurance || [];
  el.innerHTML = `
  <div class="grid2">
    <section class="card"><h2>예적금·청약·연금</h2>${saves.length ? `<table class="tbl num"><tbody>${saves.map((i) => `<tr><td>${esc(i.name)}</td><td>${won(i.value)}</td></tr>`).join('')}<tr class="sel"><td><b>합계</b></td><td><b>${won(saves.reduce((s, i) => s + i.value, 0))}</b></td></tr></tbody></table>` : '<p class="muted">없습니다.</p>'}</section>
    <section class="card"><h2>보험</h2>${ins.length ? `<table class="tbl"><thead><tr><th>보험</th><th>상태</th><th>기간</th></tr></thead><tbody>${ins.map((i) => `<tr><td>${esc(i.name)}<div class="muted small">${esc(i.company)}</div></td><td>${esc(i.status)}</td><td class="nowrap small">${i.start || ''} ~ ${i.end || ''}${i.end && dday(i.end) >= 0 && dday(i.end) <= 365 ? ` <span class="pill neg">D-${dday(i.end)}</span>` : ''}</td></tr>`).join('')}</tbody></table>
      <p class="muted small">보험 자산(해지환급금 등) ${man(sum.groups.보험)}원은 '기타 자산'에 포함됩니다.</p>` : '<p class="muted">없습니다.</p>'}</section>
  </div>${linkRow('finance', '금융상품 비교')}`;
}

// ───────── 기타 자산 ─────────
function viewEtc(main) {
  const st = S.store;
  const { el } = tabShell(main, 'etc', '기타 자산', [['all', '차량·실물·보험']]);
  const last = snapSummaries().at(-1);
  const items = last ? last.sum.items.filter((i) => i.side === 'asset' && ['차량·동산', '보험', '기타'].includes(i.group) && !i.excluded && (i.amount || i.manual)) : [];
  st.etcInfo ||= {};
  el.innerHTML = `
  ${items.length ? items.map((i) => {
    const info = st.etcInfo[i.name] || {};
    const dep = info.buyPrice && i.value ? i.value - info.buyPrice : null;
    const yrs = info.buyDate ? (Date.now() - Date.parse(info.buyDate)) / 864e5 / 365.25 : null;
    return `<article class="card"><div class="row between"><h2>${esc(i.name)}</h2><span class="pill">${esc(i.group)}</span></div>
      <div class="est-grid"><div><span class="k">현재 가치</span><b>${man(i.value)}원</b><span class="muted small">뱅샐 기준</span></div>
      <div><span class="k">구입가</span><b>${info.buyPrice ? `${man(info.buyPrice)}원` : '입력 필요'}</b><span class="muted small">${info.buyDate ? `${info.buyDate} · ${yrs.toFixed(1)}년` : ''}</span></div>
      <div><span class="k">감가</span><b class="${dep < 0 ? 'neg' : ''}">${dep != null ? `${signMan(dep)}원` : '-'}</b><span class="muted small">${dep != null && yrs > 0.3 ? `연 ${man(dep / yrs)}` : ''}</span></div>
      <div><span class="k">메모</span><b class="small">${esc(info.memo || '-')}</b></div></div>
      ${Sync.viewOnly() ? '' : `<details class="mt-s"><summary>정보 입력</summary><form class="etc-form inline-form" data-name="${esc(i.name)}"><label>구입일<input name="buyDate" type="date" value="${esc(info.buyDate || '')}"></label><label>구입가<input name="buyPrice" inputmode="numeric" value="${info.buyPrice || ''}"></label><label>메모(연식·주행거리 등)<input name="memo" value="${esc(info.memo || '')}"></label><button class="primary">저장</button></form></details>`}
    </article>`;
  }).join('') : '<section class="card"><p class="muted">뱅샐에 등록된 차량·실물 자산이 없습니다. 뱅샐 앱의 자산 → 직접 추가로 등록하거나, 설정 → 계좌 보정에서 직접 항목을 추가하세요.</p></section>'}
  ${linkRow('car', '차량 시세')}`;
  el.querySelectorAll('.etc-form').forEach((f) => { f.onsubmit = async (e) => { e.preventDefault(); st.etcInfo[f.dataset.name] = { buyDate: f.buyDate.value || null, buyPrice: Number(String(f.buyPrice.value).replace(/[,\s원]/g, '')) || null, memo: f.memo.value.trim() }; await persist(); renderApp(); }; });
}

// ───────── 점검·전략 ─────────
function viewCheck(main) {
  const items = [['issues', '점검·알림'], ['verify', '확인할 항목'], ['future', '미래 전망']];
  if (S.store.bsLedger.length) items.push(['review', '뱅샐 분류 점검'], ['guide', '분류 가이드']);
  const { cur, el } = tabShell(main, 'check', '점검·전략', items);
  if (cur === 'issues') {
    viewOutlook(el, 'issues');
    const list = snapSummaries().map((x) => ({ ...x, sum: applyScope(x.sum) }));
    if (list.length > 1) { const { r, w } = netWorthPeriod(list, 'check'); el.insertAdjacentHTML('beforeend', `<h2 class="sec-title">기간 재무 변화</h2>${periodBar(r, { units: false })}${netWorthChangeHtml(r, w, BS_GROUPS.filter((g) => assetScope().groups.includes(g)))}`); }
  }
  else if (cur === 'verify') viewVerify(el);
  else if (cur === 'future') viewOutlook(el, 'future');
  else { S.ui.rvMode = cur === 'guide' ? 'guide' : 'todo'; viewReview(el); }
}

// ───────── 점검 · 확인할 항목 (증권사 자료가 앱에 제대로 들어왔는지 사용자가 직접 대조) ─────────
function viewVerify(el) {
  const b = S.store.broker;
  const steps = `<section class="card"><h2>이 순서로 확인하세요</h2>
    <ol class="plan small">
      <li><b>자료 다시 불러오기:</b> 설정 → 드라이브 자료의 <b>드라이브 자료 전부 다시 불러오기</b>를 한 번 누릅니다(앱이 새로워지면 예전에 못 읽은 파일을 다시 시도합니다).</li>
      <li><b>총 투자자산 대조:</b> 투자 → 요약의 <b>총 투자자산</b>을 ETF쇼핑 포트폴리오 합계, 뱅크샐러드 투자 합계와 비교합니다. 세 값이 몇 %p 안에서 비슷하면 정상입니다.</li>
      <li><b>평가 누락 경고:</b> 투자 요약에 <b>⚠ 평가 누락 가능</b> 카드가 남아 있으면, 아래 표에서 해당 계좌의 읽은 기간과 보유 종목 수를 확인하고 증권사 앱의 실제 잔고와 맞춰 봅니다.</li>
      <li><b>해외 계좌:</b> 미래에셋 해외 계좌(…9660·…8160·…2480 등)의 보유 종목이 증권사 앱의 해외 잔고와 같은지 봅니다. 수량이 다르면 해당 연도 PDF가 빠졌는지 확인합니다.</li>
      <li><b>이전 거래 없는 매도:</b> 아래 표에 건수가 있는 계좌는 매입 기록이 이 앱에 없는 종목을 판 것입니다. 예전 연도 거래내역 PDF를 드라이브에 더 넣으면 줄어듭니다.</li>
    </ol></section>`;
  if (!b.rows.length) { el.innerHTML = `<p class="muted small">증권사 PDF가 아직 들어오지 않았습니다. 설정에서 드라이브 자료를 불러오면 계좌별 점검표가 나옵니다.</p>${steps}`; return; }
  const A = brokerAnalysis();
  const latest = Object.values(A.accts).map((a) => a.last || '').sort().at(-1) || '';
  const daysBefore = (d) => (d && latest ? Math.round((new Date(latest) - new Date(d)) / 864e5) : 0);
  const rowsOf = {};
  for (const x of b.rows) (rowsOf[x.acct] ||= []).push(x);
  const trivial = /소액이체인증|온주전환|티커변경|세금환급|종목교체|원화주문/;
  const lines = Object.keys(A.accts).sort().map((k) => {
    const a = A.accts[k], rs = rowsOf[k] || [];
    const dep = Object.values(a.months).reduce((t, m) => t + (m.inExt || 0) + (m.inInt || 0) - (m.outExt || 0) - (m.outInt || 0), 0);
    const hold = a.positions.length, valued = a.positions.filter((p) => !p.cur || p.cur === 'KRW' || p.cur === 'USD').length;
    const other = rs.filter((x) => x.t === 'OTHER' && !trivial.test(x.k));
    const flags = [];
    if (dep >= 1e6 && !valued) flags.push(['neg', '평가 누락 가능 — 넣은 돈은 있는데 평가할 보유 종목이 없음']);
    if (a.uncovered.length) flags.push(['neg', `이전 거래 없는 매도 ${a.uncovered.length}건`]);
    if (other.length) flags.push(['neg', `분류 못 한 거래 ${other.length}건(${[...new Set(other.map((x) => x.k))].slice(0, 3).map(esc).join(', ')})`]);
    if (daysBefore(a.last) > 45) flags.push(['', `자료가 ${a.last}까지 — 최신(${latest})보다 ${daysBefore(a.last)}일 이전`]);
    const cur = a.positions.filter((p) => p.cur && p.cur !== 'KRW');
    if (cur.some((p) => p.cur !== 'USD')) flags.push(['', '달러가 아닌 외화 종목 포함 — 평가에서 제외됨']);
    return `<tr><td class="l"><b>${esc(brAcctName(k))}</b><div class="muted small">${a.first || ''} ~ ${a.last || ''} · 거래 ${rs.length.toLocaleString('ko-KR')}건</div></td>
      <td>${hold}종목${cur.length ? `<div class="muted small">해외 ${cur.length}</div>` : ''}</td><td>${won(dep)}</td>
      <td class="l">${flags.length ? flags.map(([c, t]) => `<span class="pill ${c}">${t}</span>`).join(' ') : '<span class="pill on">이상 없음</span>'}</td></tr>`;
  }).join('');
  el.innerHTML = `${steps}
  <section class="card"><h2>계좌별 점검표</h2>
    <p class="muted small">앱이 읽은 증권사 PDF 기준입니다. 순입금에는 같은 증권사 안의 내부 이체도 포함됩니다.</p>
    <div class="scroll"><table class="tbl num"><thead><tr><th class="l">계좌</th><th>보유</th><th>순입금</th><th class="l">점검 결과</th></tr></thead><tbody>${lines}</tbody></table></div></section>
  <section class="card"><h2>알려진 한계</h2><ul class="plan small">
    <li>시세 파일에 없는 종목은 산 가격(원가)으로 평가합니다. 화면의 "원가로 평가한 종목" 목록에 나옵니다.</li>
    <li>달러가 아닌 외화(엔화 등) 종목과 달러 예수금은 총 투자자산에 넣지 않습니다.</li>
    <li>해외 종목의 원화 원가는 산 날이 아니라 그 달 환율로 환산해 어림합니다.</li>
    <li>메리츠 RP 이자는 반영하지 않습니다.</li></ul></section>`;
}

const propKey2 = (s) => String(s || '').replace(/\s+/g, '');

// ───────── 투자 · 증권사 실적 (증권사 거래내역 PDF) ─────────
/** 월별 손익 막대(양수·음수) + 누적 선 */
function pnlBars(labels, values) {
  const narrow = window.innerWidth < 860;
  const W = narrow ? 400 : 760, H = narrow ? 210 : 250, L = narrow ? 54 : 64, R = 10, T = 14, B = 30;
  const cum = []; values.reduce((s, v, i) => (cum[i] = s + v), 0);
  const all = [...values, ...cum, 0];
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi === lo) hi = lo + 1;
  const step = niceStep(hi - lo);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const gw = (W - L - R) / Math.max(1, labels.length), bw = Math.min(28, gw * 0.62);
  let g = '';
  for (let v = lo; v <= hi + 1e-6; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" class="tick" text-anchor="end">${man(v)}</text>`;
  g += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)" stroke-width="1.5"/>`;
  const every = Math.ceil(labels.length / (narrow ? 6 : 12));
  labels.forEach((lab, i) => {
    const cx = L + gw * i + gw / 2, v = values[i] || 0;
    g += `<rect x="${cx - bw / 2}" y="${Math.min(y(v), y(0))}" width="${bw}" height="${Math.max(1, Math.abs(y(v) - y(0)))}" rx="3" fill="${v < 0 ? 'var(--c-expense)' : 'var(--c-income)'}"><title>${esc(lab)} 실현손익 ${won(v)} · 누적 ${won(cum[i])}</title></rect>`;
    if (i % every === 0 || i === labels.length - 1) g += `<text x="${cx}" y="${H - 10}" class="tick" text-anchor="middle">${esc(lab)}</text>`;
  });
  if (labels.length > 1) g += `<polyline fill="none" stroke="var(--c-accent)" stroke-width="2" points="${cum.map((v, i) => `${L + gw * i + gw / 2},${y(v)}`).join(' ')}"/>`;
  return `<div class="legend"><span><i style="background:var(--c-income)"></i>월 실현손익(이익)</span><span><i style="background:var(--c-expense)"></i>(손실)</span>${labels.length > 1 ? '<span><i style="background:var(--c-accent)"></i>누적</span>' : ''}</div><svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${g}</svg>`;
}
const mw = (v) => (Math.abs(v) < 1e5 ? won(v) : `${man(v)}원`);
/** 표가 길면 앞부분만 보이고 나머지는 펼쳐 보기 */
const foldRows = (rows, head, n = 15) => rows.length <= n ? rows.join('') : `${rows.slice(0, n).join('')}<tr><td colspan="${head}" class="l"><details><summary class="small">나머지 ${rows.length - n}개 보기</summary><table class="tbl num"><tbody>${rows.slice(n).join('')}</tbody></table></details></td></tr>`;
const brAcctName = (k) => { const [br, m] = k.split(':'); return `${BROKERS[br] || br} ${m}`; };
const sumAgg = (list) => list.reduce((t, a) => { for (const k of ['buy', 'sell', 'realized', 'fee', 'tax', 'div', 'int', 'wht', 'inExt', 'outExt', 'inInt', 'outInt', 'trades', 'uncovered']) t[k] = (t[k] || 0) + (a[k] || 0); for (const [c, o] of Object.entries(a.fx || {})) { t.fx[c] ||= { realized: 0, div: 0 }; t.fx[c].realized += o.realized; t.fx[c].div += o.div; } return t; }, { fx: {} });

function viewBroker(el) {
  const st = S.store, b = st.broker;
  if (!b.rows.length) {
    el.innerHTML = `<section class="card"><h2>증권사 거래내역이 아직 없습니다</h2>
      <p class="muted">월초에 증권사에서 <b>지난달 거래내역 PDF</b>를 받아 구글드라이브의 <b>셀프자산관리 폴더</b>(또는 편한가계부 백업·뱅샐 파일이 있는 폴더)에 올리면, 동기화할 때 자동으로 읽어 실현손익·수수료·세금·배당·입출금을 월별로 정리합니다.</p>
      <ul class="plan small"><li><b>키움증권</b>: 영웅문·홈페이지 → 잔고 및 거래 명세서(PDF)</li><li><b>미래에셋증권</b>: 홈페이지 → 거래내역서(증명서, PDF)</li><li>처음 한 번은 1년치를 받아 두면 그 뒤로는 매달 지난달만 올리면 됩니다.</li></ul>
      <button class="primary" id="br-go-data">데이터 화면으로</button></section>`;
    $('#br-go-data').onclick = () => go('data');
    return;
  }
  const A = brokerAnalysis();
  const r = periodRange('invest', Object.keys(A.months), { def: 'all' });
  const ySel = r.p === 'all' ? 'all' : 'p';
  const accts = Object.keys(A.accts).sort();
  const aSel = accts.includes(S.ui.brAcct) ? S.ui.brAcct : 'all';
  const inY = (d) => r.set.has(d.slice(0, 7)) || (r.from && d.slice(0, 7) >= r.from && d.slice(0, 7) <= r.to);
  const src = aSel === 'all' ? A.months : A.accts[aSel].months;
  const months = Object.keys(src).sort().filter(inY);
  const T = sumAgg(months.map((m) => src[m]));
  const cost = T.fee + T.tax;
  const netIn = T.inExt - T.outExt;
  const perAcct = accts.filter((k) => aSel === 'all' || k === aSel);
  // 종목별 실현손익(선택 연도)
  const stocks = perAcct.flatMap((k) => A.accts[k].stocks.map((s) => ({ ...s, acct: k, v: Object.entries(s.byMonth || {}).reduce((a, [m, x]) => a + (r.set.has(m) ? x : 0), 0) }))).filter((s) => Math.abs(s.v) >= 1 && s.cur === 'KRW');
  const top = [...stocks].sort((p, q) => q.v - p.v).slice(0, 8), worst = [...stocks].sort((p, q) => p.v - q.v).filter((s) => s.v < 0).slice(0, 8);
  // 보유 종목(거래로 계산) + 뱅샐 최신 평가액 매칭
  const snap = st.snapshots.at(-1);
  const bsVal = (p, acct) => {
    if (!snap?.holdings?.length) return null;
    const br = acct.startsWith('kiwoom') ? /키움/ : acct.startsWith('mirae') ? /미래/ : acct.startsWith('meritz') ? /메리츠/ : /./;
    const hit = snap.holdings.filter((h) => normName(h.name) === normName(p.name) && br.test(h.broker || ''));
    return hit.length ? hit.reduce((s, h) => s + (h.value || 0), 0) : null;
  };
  const pos = perAcct.flatMap((k) => A.accts[k].positions.map((p) => ({ ...p, acct: k, value: bsVal(p, k) })));
  const posCost = pos.filter((p) => p.cur === 'KRW').reduce((s, p) => s + p.cost, 0);
  const matched = pos.filter((p) => p.value != null);
  // 입출금
  const flows = b.rows.filter((x) => (x.t === 'IN' || x.t === 'OUT') && inY(x.d) && (aSel === 'all' || x.acct === aSel));
  const uncovered = perAcct.flatMap((k) => A.accts[k].uncovered.filter((u) => inY(u.d)).map((u) => ({ ...u, acct: k })));
  const fxDiv = T.fx.USD?.div || 0;
  const scopeOf = (x) => b.flags[x.id] || x.scope;

  el.innerHTML = `
  ${periodBar(r, { units: false, what: '증권사 거래내역' })}
  <div class="row wrap mb-s"><select id="br-acct"><option value="all">모든 계좌</option>${accts.map((k) => `<option value="${k}" ${k === aSel ? 'selected' : ''}>${esc(brAcctName(k))}</option>`).join('')}</select></div>
  <section class="kpis">
    <div class="kpi"><div class="k-label">실현손익</div><div class="k-val ${T.realized < 0 ? 'neg' : 'pos'}">${T.realized > 0 ? '+' : ''}${mw(T.realized)}</div><span class="delta">수수료·거래세 뺀 금액 · 매매 ${nf.format(T.trades)}건</span></div>
    <div class="kpi"><div class="k-label">거래 비용</div><div class="k-val">${mw(cost)}</div><span class="delta">수수료 ${mw(T.fee)} · 거래세 ${mw(T.tax)}${T.sell ? ` · 매도액의 ${((cost / T.sell) * 100).toFixed(2)}%` : ''}</span></div>
    <div class="kpi"><div class="k-label">배당·이자 (세후)</div><div class="k-val">${mw(T.div + T.int)}</div><span class="delta">원천징수 ${mw(T.wht)}${fxDiv ? ` · 해외 배당 $${fxDiv.toFixed(2)}` : ''}</span></div>
    <div class="kpi"><div class="k-label">외부 순입금</div><div class="k-val">${signMan(netIn)}원</div><span class="delta">은행 등에서 넣은 돈 ${man(T.inExt)} − 뺀 돈 ${man(T.outExt)}${T.inInt || T.outInt ? ` · 본인 계좌 간 이동 ${man(T.inInt - T.outInt)}(원금 아님)` : ''}</span></div>
  </section>
  <section class="card"><h2>월별 실현손익 <span class="muted small">${ym(r.from)}~${ym(r.to)}</span></h2>
    ${months.length ? pnlBars(months.map((m) => m.slice(2).replace('-', '.')), months.map((m) => src[m].realized)) : '<p class="muted">선택한 기간에 거래가 없습니다.</p>'}
    <div class="scroll mt-s"><table class="tbl num"><thead><tr><th>월</th><th>매수</th><th>매도</th><th>실현손익</th><th>수수료</th><th>거래세</th><th>배당·이자</th><th>외부 입금</th><th>외부 출금</th><th>계좌 간 이동</th></tr></thead>
    <tbody>${[...months].reverse().map((m) => { const a = src[m]; return `<tr><td>${m}</td><td>${man(a.buy)}</td><td>${man(a.sell)}</td><td class="${a.realized < 0 ? 'neg' : 'pos'}">${signMan(a.realized)}</td><td>${nf.format(Math.round(a.fee))}</td><td>${nf.format(Math.round(a.tax))}</td><td>${nf.format(Math.round(a.div + a.int))}</td><td>${a.inExt ? man(a.inExt) : '-'}</td><td>${a.outExt ? man(a.outExt) : '-'}</td><td>${a.inInt || a.outInt ? signMan(a.inInt - a.outInt) : '-'}</td></tr>`; }).join('')}
    <tr class="total"><td>합계</td><td>${man(T.buy)}</td><td>${man(T.sell)}</td><td class="${T.realized < 0 ? 'neg' : 'pos'}">${signMan(T.realized)}</td><td>${nf.format(Math.round(T.fee))}</td><td>${nf.format(Math.round(T.tax))}</td><td>${nf.format(Math.round(T.div + T.int))}</td><td>${man(T.inExt)}</td><td>${man(T.outExt)}</td><td>${signMan(T.inInt - T.outInt)}</td></tr></tbody></table></div>
    <p class="muted small">실현손익은 계좌·종목별 <b>이동평균 매입단가</b>로 계산합니다(키움 일별 실현손익과 같은 방식). 매수 수수료는 원가에, 매도 수수료·거래세는 매도 금액에서 뺍니다. 평가손익(미실현)은 아래 보유 종목에서 봅니다.</p>
  </section>
  <div class="grid2">
    <section class="card"><h2>종목별 실현손익 · 이익 상위</h2>${top.length ? `<table class="tbl num"><tbody>${top.map((s) => `<tr><td class="l">${esc(s.name)}${aSel === 'all' && accts.length > 1 ? ` <span class="muted small">${esc(BROKERS[s.acct.split(':')[0]] || '')}</span>` : ''}</td><td class="pos">${signMan(s.v)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">없음</p>'}</section>
    <section class="card"><h2>종목별 실현손익 · 손실 상위</h2>${worst.length ? `<table class="tbl num"><tbody>${worst.map((s) => `<tr><td class="l">${esc(s.name)}${aSel === 'all' && accts.length > 1 ? ` <span class="muted small">${esc(BROKERS[s.acct.split(':')[0]] || '')}</span>` : ''}</td><td class="neg">${signMan(s.v)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">손실 종목 없음</p>'}</section>
  </div>
  <section class="card"><h2>보유 종목 · 거래내역 기준 평단 <span class="muted small">${pos.length}종목 · 원가 ${man(posCost)}원</span></h2>
    ${pos.length ? `<div class="scroll"><table class="tbl num"><thead><tr><th class="l">종목</th><th class="l">계좌</th><th>수량</th><th>평균 단가</th><th>매입 원가</th><th>뱅샐 평가액</th><th>평가손익</th></tr></thead><tbody>
    ${foldRows(pos.map((p) => `<tr><td class="l">${esc(p.name)}</td><td class="l small">${esc(brAcctName(p.acct))}</td><td>${nf.format(p.qty)}</td><td>${nf.format(Math.round(p.avg))}</td><td>${nf.format(Math.round(p.cost))}</td><td>${p.value == null ? '-' : nf.format(Math.round(p.value))}</td><td class="${p.value != null && p.value < p.cost ? 'neg' : 'pos'}">${p.value == null ? '-' : `${signMan(p.value - p.cost)} (${signPct((p.value / p.cost - 1) * 100)})`}</td></tr>`), 7)}</tbody></table></div>
    <p class="muted small">평단은 거래내역 PDF로 계산한 값입니다. 평가액은 가장 최근 뱅샐 스냅샷(${snap ? esc(snap.month) : '없음'})에서 같은 증권사·종목명을 찾아 붙였습니다(${matched.length}/${pos.length}종목). 시점이 달라 참고용입니다.</p>` : '<p class="muted">거래내역상 남아 있는 종목이 없습니다.</p>'}
  </section>
  <section class="card"><h2>계좌별 데이터 상태</h2>
    <div class="scroll"><table class="tbl"><thead><tr><th>계좌</th><th>반영 기간</th><th>파일</th><th>검증</th></tr></thead><tbody>
    ${accts.map((k) => {
      const a = A.accts[k], fs = b.files.filter((f) => f.acctKey === k), stmt = b.stmt[k];
      const hc = stmt ? holdingsCheck(stmt.holdings, a.positions) : null;
      const checks = [];
      if (hc) checks.push(hc.diff.length ? `<span class="warn">명세서 보유 수량과 다른 종목 ${hc.diff.length}개 (${hc.diff.slice(0, 3).map((d) => esc(d.name)).join(', ')})</span>` : `명세서(${esc(stmt.asOf)}) 보유 ${hc.ok}종목 수량 일치`);
      if (hc?.prior.length) checks.push(`<span class="muted">이전부터 보유(원가 없음): ${hc.prior.map((p) => esc(p.name)).join(', ')} → 뱅샐 잔고로 관리</span>`);
      const sb = fs.filter((f) => f.settleBad), cb = fs.filter((f) => f.cashBad?.length);
      if (fs.some((f) => f.settleBad != null)) checks.push(sb.length ? `<span class="warn">결제 기록 불일치 파일 ${sb.length}개</span>` : '매매·결제 기록 일치');
      checks.push(cb.length ? `<span class="muted">예수금 흐름 차이 ${cb.reduce((n, f) => n + f.cashBad.length, 0)}일 (미수·외화 등)</span>` : '예수금 흐름 일치');
      if (a.lastCash != null) checks.push(`마지막 예수금 ${won(a.lastCash)}`);
      return `<tr><td class="nowrap">${esc(brAcctName(k))}</td><td class="nowrap">${a.first} ~ ${a.last}</td><td class="small">${fs.map((f) => `${esc(f.from || '')}~${esc(f.to || '')} <span class="muted">(${nf.format(f.count)}건)</span>`).join('<br>')}</td><td class="small">${checks.join('<br>')}</td></tr>`;
    }).join('')}</tbody></table></div>
  </section>
  <section class="card"><h2>입출금 분류 <span class="muted small">${ym(r.from)}~${ym(r.to)} ${flows.length}건</span></h2>
    <p class="muted small">은행 ↔ 증권계좌는 <b>외부</b>(투자원금), 본인 증권계좌끼리는 <b>내부 이동</b>(원금 아님)으로 셉니다. 출처가 없는 입금은 외부로 가정했으니 다르면 바꿔 주세요.</p>
    ${flows.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>날짜</th><th>계좌</th><th>구분</th><th class="r">금액</th><th>출처·근거</th><th>분류</th></tr></thead><tbody>
    ${foldRows([...flows].reverse().map((x) => `<tr><td class="nowrap">${x.d}</td><td class="small nowrap">${esc(brAcctName(x.acct))}</td><td>${esc(x.k)}</td><td class="r nowrap">${x.t === 'OUT' ? '−' : '+'}${won(x.a)}</td><td class="small">${esc(x.why || x.cp || '')}</td>
      <td><select data-flag="${x.id}" ${Sync.viewOnly() ? 'disabled' : ''}><option value="ext" ${scopeOf(x) === 'ext' ? 'selected' : ''}>외부(원금)</option><option value="int" ${scopeOf(x) === 'int' ? 'selected' : ''}>내부 이동</option><option value="skip" ${b.flags[x.id] === 'skip' ? 'selected' : ''}>집계 제외</option></select></td></tr>`), 6, 12)}</tbody></table></div>` : '<p class="muted">입출금이 없습니다.</p>'}
  </section>
  ${uncovered.length ? `<section class="card"><h2>매입 원가가 없는 매도 ${uncovered.length}건</h2><p class="muted small">반영된 거래내역 이전에 산 주식을 판 경우입니다. 이전 보유분은 뱅샐 잔고 기준으로 보기로 해서 실현손익에서 빼고, 매도 금액만 표시합니다.</p>
    <table class="tbl num"><tbody>${uncovered.slice(0, 30).map((u) => `<tr><td class="l">${u.d}</td><td class="l">${esc(u.name)}</td><td>${nf.format(u.qty)}주</td><td>${won(u.proceeds)}</td></tr>`).join('')}</tbody></table></section>` : ''}`;
  $('#br-acct').onchange = (e) => { S.ui.brAcct = e.target.value; renderApp(); };
  el.querySelectorAll('[data-flag]').forEach((s) => {
    s.onchange = async () => {
      const row = b.rows.find((x) => x.id === s.dataset.flag);
      if (s.value === row.scope) delete b.flags[row.id]; else b.flags[row.id] = s.value;
      S.brokerCache = null;
      await persist(); renderApp();
    };
  });
}

DETAIL.loan = (name) => {
  const L = snapSummaries().at(-1); const l = (L?.snap.loans || []).find((x) => x.name === name); if (!l) return null;
  const d = l.maturity ? dday(l.maturity) : null;
  const rows = [['대출 기관', l.lender], ['종류', l.kind], ['실행일', l.opened || '-'], ['만기', l.maturity ? `${l.maturity}${d != null ? (d >= 0 ? ` (D-${d})` : ' (지남)') : ''}` : '-'], ['잔액', won(l.balance)], ['금리', l.rate == null ? '-' : `${l.rate}%`], ['월 이자(추정)', won((l.balance * (l.rate || 0)) / 1200)], ['연 이자(추정)', won((l.balance * (l.rate || 0)) / 100)]];
  return { title: l.name, html: `<table class="tbl"><tbody>${rows.map(([k, v]) => `<tr><td class="muted">${k}</td><td class="r">${esc(String(v ?? '-'))}</td></tr>`).join('')}</tbody></table><p class="muted small">월 이자는 잔액 × 금리 ÷ 12로 어림한 값입니다. ${monthLabel(L.sum.month)} 기준.</p>` };
};
