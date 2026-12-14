// 기간 선택을 쓰는 화면들: 홈 순자산 추이·변화 분석, 현금흐름, 소비 분석, 투자 추이·보유 종목, 시장 지표, 부동산·금융 추이

// ───────── 홈: 순자산 추이 + 보기 범위 변화 분석 ─────────
const NW_MODES = [['amt', '금액'], ['dAmt', '시작 대비 증감액'], ['dPct', '시작 대비 증감률'], ['mbar', '기간별 증감'], ['groups', '자산군 구성']];
const finOf = (s) => BS_GROUPS.filter((g) => !['부동산', '차량·동산'].includes(g) && assetScope().groups.includes(g)).reduce((a, g) => a + s.groups[g], 0);
/** 스냅샷 목록 + 기간 → 추이 카드 HTML과 변화 분석 카드 HTML */
function netWorthPeriod(list, key = 'home') {
  const H = assetHistory();
  const r = periodRange(key, assetMonths(), { def: 'all' });
  const w = pointWindow(list, r, (x) => x.sum.month);
  return { r, w, H };
}
function netWorthTrendHtml(r, w, shownGroups) {
  const mode = NW_MODES.some(([k]) => k === S.ui.nwMode) ? S.ui.nwMode : 'amt';
  const seg = `<div class="seg sm" id="nw-mode">${NW_MODES.map(([k, l]) => `<button data-nw="${k}" class="${k === mode ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (!w.end) return `<section class="card"><h2>순자산 추이</h2>${seg}<p class="muted">선택한 기간에 스냅샷이 없습니다. 기간을 넓혀 보세요.</p></section>`;
  const P = pointsByUnit(w.pts, r.unit, (x) => x.sum.month);
  const labels = P.map((p) => p.label), S0 = w.base.sum;
  const sc = S0.scoped;
  let body = '';
  if (P.length < 2 && mode !== 'groups') body = `<p class="muted">기간 안 스냅샷이 ${monthLabel(w.end.sum.month)} 하나뿐입니다. 기간을 넓히거나 매달 뱅샐 파일을 넣으면 추이가 그려집니다.</p>`;
  else if (mode === 'amt') body = comboChart({ labels, lines: [
    { name: sc ? `순자산(${scopeLabel()})` : '순자산', values: P.map((p) => p.item.sum.net), color: 'var(--brand)', area: true },
    { name: '금융자산', values: P.map((p) => finOf(p.item.sum)), color: 'var(--c-accent)' },
    { name: '부채', values: P.map((p) => p.item.sum.debt), color: 'var(--c-expense)', dash: true }] });
  else if (mode === 'dAmt') body = comboChart({ labels, lines: [
    { name: '순자산 증감', values: P.map((p) => p.item.sum.net - S0.net), color: 'var(--brand)', area: true },
    { name: '금융자산 증감', values: P.map((p) => finOf(p.item.sum) - finOf(S0)), color: 'var(--c-accent)' }] });
  else if (mode === 'dPct') body = comboChart({ labels, money: false, fmt: (v) => `${Math.round(v * 10) / 10}%`, lines: [
    { name: '순자산 증감률', values: P.map((p) => (S0.net ? (p.item.sum.net / S0.net - 1) * 100 : null)), color: 'var(--brand)', area: true },
    { name: '금융자산 증감률', values: P.map((p) => (finOf(S0) ? (finOf(p.item.sum) / finOf(S0) - 1) * 100 : null)), color: 'var(--c-accent)' }] });
  else if (mode === 'mbar') {
    const d = P.map((p, i) => (i ? p.item.sum.net - P[i - 1].item.sum.net : null));
    body = comboChart({ labels: labels.slice(1), bars: [{ name: '직전 시점 대비 순자산 증감', values: d.slice(1), color: 'var(--c-income)', signColor: 'var(--c-expense)' }],
      lines: [{ name: '기간 누적 증감', values: d.slice(1).reduce((a, v, i) => [...a, (a[i - 1] || 0) + v], []), color: 'var(--brand)' }], barAxis: 'left' });
  } else body = stackBars(labels, P.map((p) => p.item.sum.groups), shownGroups);
  return `<section class="card"><div class="row between wrap"><h2>순자산 추이 <span class="muted small">${labels[0] || ''} ~ ${labels.at(-1) || ''} · ${r.unit === 'm' ? '월별' : r.unit === 'q' ? '분기별' : '연도별'}(각 구간 마지막 스냅샷)</span></h2>${seg}</div>${body}</section>`;
}
function netWorthChangeHtml(r, w, shownGroups) {
  if (!w.end) return '';
  const a = w.base.sum, b = w.end.sum;
  const sameOne = w.base === w.end;
  const fs = flowStats();
  const between = fs.flow.filter((x) => x.month > a.month && x.month <= b.month);
  const saved = between.reduce((s, x) => s + x.saving, 0);
  const dNet = b.net - a.net;
  const rows = [...shownGroups.map((g) => ({ name: g, d: b.groups[g] - a.groups[g] })), ...(assetScope().debt ? [{ name: '부채(감소가 +)', d: a.debt - b.debt }] : [])].filter((x) => Math.abs(x.d) >= 1);
  const max = Math.max(1, ...rows.map((x) => Math.abs(x.d)));
  const when = (x) => `${monthLabel(x.sum.month)} <span class="muted small">(추출 ${esc(fmtDateTime(x.snap.exportedAt).slice(0, 10))})</span>`;
  return `<section class="card">
    <h2>${b.scoped ? '보기 범위' : '순자산'} 변화 분석 <span class="muted small">${esc(scopeLabel())}</span></h2>
    <p class="small">선택 기간 <b>${ymFull(r.from)} ~ ${ymFull(r.to)}</b> → 실제 비교 시점 ${when(w.base)} → ${when(w.end)}${w.baseInside && !sameOne && r.p !== 'all' ? ' <span class="warn">(기간 시작 전 스냅샷이 없어 기간 안 첫 스냅샷부터 비교)</span>' : ''}</p>
    ${sameOne ? '<p class="muted">기간 안에 비교할 스냅샷이 하나뿐입니다. 기간을 넓혀 보세요.</p>' : `
    <div class="kpis">
      <div class="kpi"><div class="k-label">시작 금액</div><div class="k-val">${man(a.net)}원</div><span class="delta">${ym(a.month)}</span></div>
      <div class="kpi"><div class="k-label">종료 금액</div><div class="k-val">${man(b.net)}원</div><span class="delta">${ym(b.month)}</span></div>
      <div class="kpi"><div class="k-label">증감액 · 증감률</div><div class="k-val ${tone(dNet)}">${sMan(dNet)}원</div><span class="delta">${sPct(a.net ? (dNet / Math.abs(a.net)) * 100 : null, 2)}</span></div>
      <div class="kpi"><div class="k-label">원인 나누기 (추정)</div><div class="k-val small-val">저축 ${sMan(saved)}</div><span class="delta">평가·기타 ${sMan(dNet - saved)} · 가계부 ${between.length}개월</span></div>
    </div>
    <div class="sbars">${rows.map((x) => `<div class="sbar"><span class="sb-name">${esc(x.name)}</span><span class="sb-track"><span class="sb-mid"></span><span class="sb-fill ${x.d < 0 ? 'neg' : 'pos'}" style="${x.d < 0 ? 'right:50%' : 'left:50%'};width:${(Math.abs(x.d) / max) * 50}%"></span></span><span class="sb-val ${x.d < 0 ? 'neg' : 'pos'}">${sMan(x.d)}</span></div>`).join('')}</div>
    <p class="muted small">저축은 편한가계부 수입−지출 합계, 나머지는 주가·시세 변동과 가계부 누락 등을 합친 추정치입니다.</p>`}
  </section>`;
}
function bindNwMode() { const s = $('#nw-mode'); if (s) s.onclick = (e) => { const b = e.target.closest('[data-nw]'); if (b) { S.ui.nwMode = b.dataset.nw; renderApp(); } }; }

// ───────── 현금·소비: 현금흐름 ─────────
function cashPeriod(months) {
  const r = periodRange('cash', months, { complete: true });
  const p = prevRange(r, months);
  return { r, p };
}
function catChanges(txs, r, p) {
  if (!p) return [];
  const cur = spendingByCategory(txs, r.set), prev = spendingByCategory(txs, p.set);
  const n1 = r.months.length || 1, n0 = p.months.length || 1;
  const names = new Set([...cur.map((c) => c.name), ...prev.map((c) => c.name)]);
  return [...names].map((name) => {
    const a = (cur.find((c) => c.name === name)?.amount || 0) / n1, b = (prev.find((c) => c.name === name)?.amount || 0) / n0;
    return { name, now: a, before: b, d: a - b };
  }).filter((x) => Math.abs(x.d) >= 1e4).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
}
function changesHtml(ch, r, p, half = false) {
  if (!p) return '<p class="muted">비교할 만큼 가계부가 쌓이지 않았습니다(4개월 이상 필요).</p>';
  const up = ch.filter((x) => x.d > 0).slice(0, 5), down = ch.filter((x) => x.d < 0).slice(0, 5);
  const max = Math.max(1, ...[...up, ...down].map((x) => Math.abs(x.d)));
  const bar = (x) => `<div class="sbar"><span class="sb-name">${esc(x.name)}</span><span class="sb-track"><span class="sb-mid"></span><span class="sb-fill ${x.d > 0 ? 'neg' : 'pos'}" style="${x.d < 0 ? 'right:50%' : 'left:50%'};width:${(Math.abs(x.d) / max) * 50}%"></span></span><span class="sb-val ${x.d > 0 ? 'neg' : 'pos'}">${sMan(x.d)}</span></div>`;
  return `<p class="muted small">월평균 비교 · ${half ? `기간 뒤쪽 절반 ${ym(r.from)}~${ym(r.to)} vs 앞쪽 절반 ${ym(p.from)}~${ym(p.to)} (앞선 자료가 없어 선택 기간을 반으로 나눠 비교)` : `이번 기간 ${ym(r.from)}~${ym(r.to)} vs 직전 ${ym(p.from)}~${ym(p.to)} (기간 길이가 달라도 월평균으로 비교)`}</p>
    <div class="grid2 inner"><div><h3>늘어난 지출</h3>${up.length ? `<div class="sbars">${up.map(bar).join('')}</div>` : '<p class="muted small">없음</p>'}</div>
    <div><h3>줄어든 지출</h3>${down.length ? `<div class="sbars">${down.map(bar).join('')}</div>` : '<p class="muted small">없음</p>'}</div></div>`;
}
function viewCashFlow(el, months) {
  const st = S.store, txs = cashTxs(st.transactions, st.flags);
  const { r, p } = cashPeriod(months);
  const flowAll = monthlyCashflow(txs, st.flags);
  const rows = flowAll.filter((x) => r.set.has(x.month)), prows = p ? flowAll.filter((x) => p.set.has(x.month)) : [];
  const agg = (rs) => { const t = rs.reduce((a, x) => ({ income: a.income + x.income, expense: a.expense + x.expense, nonIncome: a.nonIncome + x.nonIncome }), { income: 0, expense: 0, nonIncome: 0 }); const n = rs.length || 1; return { ...t, saving: t.income - t.expense, n: rs.length, ai: t.income / n, ae: t.expense / n, as: (t.income - t.expense) / n, rate: t.income ? ((t.income - t.expense) / t.income) * 100 : 0 }; };
  const T = agg(rows), Pv = p ? agg(prows) : null;
  const sv = savingsByMonth(txs, st.settings.savingsKeywords);
  const saved = r.months.reduce((s, m) => s + (sv[m] || 0), 0);
  const cb = changeBasis(r, p);
  const ch = cb ? catChanges(txs, cb.cur, cb.prev) : [];
  const hv = cb?.half ? { cur: agg(flowAll.filter((x) => cb.cur.set.has(x.month))), prev: agg(flowAll.filter((x) => cb.prev.set.has(x.month))) } : null;
  const B = bucketsOf(r.months, r.unit);
  const bsum = (b, k) => rows.filter((x) => b.months.includes(x.month)).reduce((s, x) => s + x[k], 0);
  const inc = incomeByCategory(txs, r.set, st.flags);
  if (S.ui.incCat && !inc.some((c) => c.name === S.ui.incCat)) S.ui.incCat = null;
  const incSubs = S.ui.incCat ? incomeBySub(txs, r.set, S.ui.incCat, st.flags) : [];
  const exp = spendingByCategory(txs, r.set);
  const big = ch[0];
  el.innerHTML = `
  ${periodBar(r)}
  <section class="kpis">
    <div class="kpi"><div class="k-label">수입 합계</div><div class="k-val">${man(T.income)}원</div><span class="delta">월평균 ${man(T.ai)}</span>${cmpLine(T.ai, Pv?.ai, { label: '직전 같은 기간 월평균' })}</div>
    <div class="kpi"><div class="k-label">지출 합계</div><div class="k-val">${man(T.expense)}원</div><span class="delta">월평균 ${man(T.ae)}</span>${cmpLine(T.ae, Pv?.ae, { goodUp: false, label: '직전 같은 기간 월평균' })}</div>
    <div class="kpi"><div class="k-label">저축 (수입 − 지출)</div><div class="k-val ${tone(T.saving)}">${sMan(T.saving)}원</div><span class="delta">월평균 ${sMan(T.as)}</span>${cmpLine(T.as, Pv?.as, { label: '직전 같은 기간 월평균' })}</div>
    <div class="kpi"><div class="k-label">저축률</div><div class="k-val ${T.rate < 10 ? 'warn' : ''}">${pct(T.rate)}</div><span class="delta">${T.n}개월 합계 기준</span>${cmpLine(T.rate, Pv?.rate, { isPct: true, label: '직전 같은 기간' })}</div>
  </section>
  <p class="note small">저축 중 저축·투자 계좌 납입 <b>${man(saved)}원</b>(저축에 이미 포함)${T.nonIncome ? ` · '소득 아님' 입금 ${man(T.nonIncome)}원은 수입에서 뺌` : ''}</p>
  ${oneOffCard(r, T)}
  <section class="card"><h2>흐름과 변화 원인</h2>
    ${p ? `<p>지출 월평균이 직전 같은 기간보다 <b class="${T.ae > Pv.ae ? 'neg' : 'pos'}">${sMan(T.ae - Pv.ae)}원</b> ${T.ae > Pv.ae ? '늘었습니다' : '줄었습니다'}.${big ? ` 가장 크게 달라진 분류는 <b>${esc(big.name)}</b>(월 ${sMan(big.d)})입니다.` : ''} 저축률은 ${pct(Pv.rate)} → ${pct(T.rate)}.</p>`
      : hv ? `<p>기간 뒤쪽 절반의 지출 월평균이 앞쪽 절반보다 <b class="${hv.cur.ae > hv.prev.ae ? 'neg' : 'pos'}">${sMan(hv.cur.ae - hv.prev.ae)}원</b> ${hv.cur.ae > hv.prev.ae ? '늘었습니다' : '줄었습니다'}.${big ? ` 가장 크게 달라진 분류는 <b>${esc(big.name)}</b>(월 ${sMan(big.d)})입니다.` : ''} 저축률은 ${pct(hv.prev.rate)} → ${pct(hv.cur.rate)}.</p>` : ''}
    ${cb ? changesHtml(ch, cb.cur, cb.prev, cb.half) : changesHtml([], r, null)}
  </section>
  <section class="card"><h2>${r.unit === 'm' ? '월별' : r.unit === 'q' ? '분기별' : '연도별'} 수입·지출·저축 <span class="muted small">표의 행을 누르면 그 기간 상세</span></h2>
    ${B.length ? comboChart({ labels: B.map((b) => b.label), bars: [{ name: '수입', values: B.map((b) => bsum(b, 'income')), color: 'var(--c-income)' }, { name: '지출', values: B.map((b) => bsum(b, 'expense')), color: 'var(--c-expense)' }], lines: [{ name: '저축', values: B.map((b) => bsum(b, 'saving')), color: 'var(--brand)' }], barAxis: 'left' }) : '<p class="muted">기간 안에 가계부가 없습니다.</p>'}
    <div class="scroll mt-s"><table class="tbl num"><thead><tr><th>${r.unit === 'm' ? '월' : '기간'}</th><th>수입</th><th>지출</th><th>저축</th><th>저축률</th></tr></thead>
    <tbody>${[...B].reverse().map((b) => { const i = bsum(b, 'income'), e = bsum(b, 'expense'); return `<tr ${dAttr(b.months.length === 1 ? `month|${b.months[0]}` : `range|${b.months[0]}|${b.months.at(-1)}`)}><td class="nowrap">${b.label}${b.months.includes(curMonth()) ? ' <span class="pill">진행 중</span>' : ''}</td><td>${won(i)}</td><td>${won(e)}</td><td class="${tone(i - e)}">${sMan(i - e)}</td><td class="${i && (i - e) / i < 0.1 ? 'warn' : ''}">${pct(i ? ((i - e) / i) * 100 : 0)}</td></tr>`; }).join('')}</tbody></table></div>
  </section>
  <div class="grid2">
    <section class="card"><h2>수입 구성 <span class="muted small">${ym(r.from)}~${ym(r.to)}</span></h2>
      ${inc.length ? `<div id="inc-bars">${hbars(inc, { active: S.ui.incCat })}</div><p class="muted small">분류를 누르면 소분류가 보입니다.</p>` : '<p class="muted">수입 내역이 없습니다.</p>'}
      ${S.ui.incCat ? `<h3 class="mt">${esc(S.ui.incCat)} · 소분류</h3>${hbars(incSubs)}` : ''}</section>
    <section class="card"><h2>지출 상위 분류 <span class="muted small">${ym(r.from)}~${ym(r.to)}</span></h2>${hbars(exp.slice(0, 8), { total: T.expense, detail: `cat|${r.months[0]}|${r.months.at(-1)}` })}
      <button class="link" id="go-spend">소비 분석에서 자세히 →</button></section>
  </div>`;
  if ($('#inc-bars')) $('#inc-bars').onclick = (e) => { const b = e.target.closest('.hbar'); if (b) { S.ui.incCat = S.ui.incCat === b.dataset.name ? null : b.dataset.name; renderApp(); } };
  $('#go-spend').onclick = () => go('cash', 'spend');
  bindOneOff();
}
/** 그래프를 흐트러뜨리는 일회성 큰 금액(보증금 인상분 등)을 골라 빼고, 평소 흐름 중심으로 보기 */
function oneOffCard(r, T) {
  const st = S.store, ro = Sync.viewOnly();
  const isOO = (t) => !!st.flags[t.id]?.oneOff;
  const inR = st.transactions.filter((t) => r.set.has(t.month) && (t.type === '수입' || t.type === '지출'));
  const flagged = inR.filter(isOO);
  const sumBy = (ty) => flagged.filter((t) => t.type === ty).reduce((s, t) => s + t.amount, 0);
  // 큰 거래 후보는 체크 여부와 상관없이 같은 기준으로 뽑아, 체크를 켜고 꺼도 목록이 그대로 남게 한다
  // 기준(월평균)은 체크 여부와 무관하게 전체 거래로 계산: 체크할 때마다 후보가 바뀌지 않도록
  const nM = r.months.length || 1, avg = (ty) => inR.filter((t) => t.type === ty && !(ty === '수입' && st.flags[t.id]?.nonIncome)).reduce((s, t) => s + t.amount, 0) / nM;
  const lim = { 수입: Math.max(3e6, avg('수입') * 0.8), 지출: Math.max(3e6, avg('지출') * 0.8) };
  const big = inR.filter((t) => !(t.type === '수입' && st.flags[t.id]?.nonIncome) && t.amount >= lim[t.type]).sort((a, b) => b.amount - a.amount).slice(0, 10);
  const rows = [...new Map([...big, ...flagged].map((t) => [t.id, t])).values()].sort((a, b) => b.amount - a.amount);
  const line = (t) => `<tr class="${isOO(t) ? 'oo-off' : ''}"><td class="c">${ro ? (isOO(t) ? '제외' : '') : `<input type="checkbox" class="oo-chk" data-id="${esc(t.id)}" ${isOO(t) ? 'checked' : ''} aria-label="그래프에서 제외">`}</td>
    <td class="nowrap">${t.date.slice(0, 10)}</td><td>${esc(t.type)}</td><td>${esc(t.category || '')}${t.description ? `<span class="muted"> · ${esc(t.description)}</span>` : ''}</td><td class="r nowrap">${won(t.amount)}</td></tr>`;
  return `<section class="card" id="oneoff"><h2>일회성 거래 <span class="muted small">보증금 인상분 같은 큰 금액을 빼고 평소 흐름만 보기</span></h2>
    <div class="row"><div class="seg"><button data-oo-mode="ex" class="${S.ui.oneOffIn ? '' : 'on'}">체크한 거래 빼고 보기</button><button data-oo-mode="in" class="${S.ui.oneOffIn ? 'on' : ''}">모두 포함해서 보기</button></div>
    <span class="muted small">${flagged.length ? `체크 ${flagged.length}건 (수입 ${man(sumBy('수입'))}원 · 지출 ${man(sumBy('지출'))}원)${S.ui.oneOffIn ? ' — 지금은 포함해서 계산 중' : ' — 그래프·합계에서 빠짐'}` : '체크한 거래 없음'}</span></div>
    ${rows.length ? `<div class="scroll mt-s"><table class="tbl num oo-tbl"><thead><tr><th class="c">제외</th><th>날짜</th><th>구분</th><th>내용</th><th class="r">금액</th></tr></thead><tbody>${rows.map(line).join('')}</tbody></table></div>` : '<p class="muted small">이 기간에는 그래프를 크게 흔드는 거래가 없습니다.</p>'}
    <p class="muted small">체크하면 그래프·합계에서 빠지고, 체크를 풀면 다시 들어갑니다. 언제든 바꿀 수 있고 원본 거래는 지워지지 않습니다. 목록에 없는 거래는 거래 메뉴의 '일회성' 칸에서 같은 방식으로 체크합니다.</p></section>`;
}
function bindOneOff() {
  const box = $('#oneoff');
  if (!box) return;
  box.onclick = (e) => {
    const m = e.target.closest('[data-oo-mode]');
    if (m) { S.ui.oneOffIn = m.dataset.ooMode === 'in'; renderApp(); }
  };
  box.onchange = async (e) => {
    const c = e.target.closest('.oo-chk');
    if (!c) return;
    const f = S.store.flags, id = c.dataset.id;
    if (c.checked) f[id] = { ...(f[id] || {}), oneOff: true };
    else if (f[id]) { delete f[id].oneOff; if (!Object.keys(f[id]).length) delete f[id]; }
    await persist(); renderApp();
  };
}

// ───────── 현금·소비: 소비 분석 ─────────
function viewSpendP(el, months) {
  const st = S.store, txs = cashTxs(st.transactions, st.flags);
  const { r, p } = cashPeriod(months);
  const exp = txs.filter((t) => t.type === '지출' && r.set.has(t.month));
  const cats = spendingByCategory(txs, r.set);
  const total = cats.reduce((s, c) => s + c.amount, 0), n = r.months.length || 1;
  if (!S.ui.cat || !cats.some((c) => c.name === S.ui.cat)) S.ui.cat = cats[0]?.name || null;
  const cat = S.ui.cat;
  const B = bucketsOf(r.months, r.unit);
  const byMC = new Map();
  for (const t of exp) { const k = `${t.month}␟${t.category}`; byMC.set(k, (byMC.get(k) || 0) + t.amount); }
  const v = (b, c) => b.months.reduce((s, m) => s + (byMC.get(`${m}␟${c}`) || 0), 0);
  const allCats = cats.map((c) => c.name);
  const fx = fixedCats(allCats);
  const fixedV = B.map((b) => allCats.filter((c) => fx.includes(c)).reduce((s, c) => s + v(b, c), 0));
  const varV = B.map((b) => allCats.filter((c) => !fx.includes(c)).reduce((s, c) => s + v(b, c), 0));
  const fixT = fixedV.reduce((s, x) => s + x, 0), varT = varV.reduce((s, x) => s + x, 0);
  const prevTotal = p ? spendingByCategory(txs, p.set).reduce((s, c) => s + c.amount, 0) / (p.months.length || 1) : null;
  const cb = changeBasis(r, p);
  const ch = cb ? catChanges(txs, cb.cur, cb.prev) : [];
  const trend = cat ? B.map((b) => v(b, cat)) : [];
  const subs = cat ? spendingBySub(txs, r.set, cat) : [];
  const merchants = cat ? topMerchants(txs, r.set, cat, 12) : [];
  // 이번 달 소비 속도: 기간과 무관한 현재 상태
  const curM = months.at(-1), prevMs = months.filter((m) => m < curM).slice(-6);
  const dayOf = (t) => +t.date.slice(8, 10);
  const expAll = txs.filter((t) => t.type === '지출');
  const cum = (list) => { const a = Array(31).fill(0); for (const t of list) a[dayOf(t) - 1] += t.amount; for (let i = 1; i < 31; i++) a[i] += a[i - 1]; return a; };
  const curCum = cum(expAll.filter((t) => t.month === curM));
  const lastDay = Math.max(1, ...expAll.filter((t) => t.month === curM).map(dayOf));
  const avgCum = prevMs.length ? cum(expAll.filter((t) => prevMs.includes(t.month))).map((x) => x / prevMs.length) : null;
  const paceDiff = avgCum ? curCum[lastDay - 1] - avgCum[lastDay - 1] : 0;
  // 요일별
  const wd = Array(7).fill(0);
  for (const t of exp) wd[new Date(t.date.slice(0, 10) + 'T00:00:00Z').getUTCDay()] += t.amount;
  const weeks = Math.max(1, n * 4.345);
  // 히트맵(상위 10개 분류 × 구간)
  const heatCats = allCats.slice(0, 10);
  const heat = `<div class="scroll"><table class="heat"><thead><tr><th></th>${B.map((b) => `<th>${b.label}</th>`).join('')}<th>평균</th></tr></thead><tbody>${heatCats.map((c) => {
    const vals = B.map((b) => v(b, c)), mx = Math.max(1, ...vals), mn = Math.min(...vals), avg = vals.reduce((s, x) => s + x, 0) / Math.max(1, vals.length);
    const k = (x) => (mx > mn ? (x - mn) / (mx - mn) : 0.25);
    return `<tr><th>${esc(c)}</th>${vals.map((x, i) => `<td style="background:rgba(200,85,61,${x ? k(x) * 0.8 + 0.06 : 0})" title="${esc(c)} ${B[i].label} ${won(x)}" class="${x && k(x) > 0.6 ? 'hot' : ''}">${x ? Math.round(x / 1e4) : ''}</td>`).join('')}<td class="avg">${Math.round(avg / 1e4)}</td></tr>`;
  }).join('')}</tbody></table></div>`;
  // 1년 전 같은 기간
  const agoSet = new Set(r.months.map((m) => addMonths(m, -12)).filter((m) => months.includes(m)));
  const yoy = agoSet.size && r.span <= 12 ? allCats.slice(0, 10).map((c) => { const a = cats.find((x) => x.name === c)?.amount || 0, b = spendingByCategory(txs, agoSet).find((x) => x.name === c)?.amount || 0; return { name: c, now: a, before: b, value: b ? (a / b - 1) * 100 : null }; }) : [];
  el.innerHTML = `
  ${periodBar(r)}
  <section class="kpis">
    <div class="kpi"><div class="k-label">지출 합계</div><div class="k-val">${man(total)}원</div><span class="delta">${n}개월</span></div>
    <div class="kpi"><div class="k-label">월평균 지출</div><div class="k-val">${man(total / n)}원</div>${cmpLine(total / n, prevTotal, { goodUp: false, label: '직전 같은 기간' })}</div>
    <div class="kpi"><div class="k-label">고정비 (월평균)</div><div class="k-val">${man(fixT / n)}원</div><span class="delta">지출의 ${pct(total ? (fixT / total) * 100 : 0)}</span></div>
    <div class="kpi"><div class="k-label">변동비 (월평균)</div><div class="k-val">${man(varT / n)}원</div><span class="delta">지출의 ${pct(total ? (varT / total) * 100 : 0)}</span></div>
  </section>
  <h2 class="sec-title">1. 전체 현황 <span class="muted small">기간 전체 지출의 크기와 흐름</span></h2>
  <section class="card"><h2>${r.unit === 'm' ? '월별' : r.unit === 'q' ? '분기별' : '연도별'} 지출 · 고정비/변동비</h2>
    ${B.length ? comboChart({ labels: B.map((b) => b.label), bars: [{ name: '고정비', values: fixedV, color: '#8a6fb0' }, { name: '변동비', values: varV, color: '#c8553d' }], lines: [{ name: '지출 합계', values: B.map((b, i) => fixedV[i] + varV[i]), color: 'var(--ink2)', dash: true }], barAxis: 'left' }) : ''}
    <p class="muted small">고정비로 볼 분류를 눌러 바꿀 수 있습니다.</p>
    <div class="chips" id="fixed-chips">${allCats.map((c) => `<button class="chipbtn ${fx.includes(c) ? 'on' : ''}" data-fc="${esc(c)}">${esc(c)}</button>`).join('')}</div>
  </section>
  <h2 class="sec-title">2. 분류 × 기간 지도 <span class="muted small">어느 분류가 언제 컸는지 한눈에</span></h2>
  <section class="card"><h2>분류 × ${r.unit === 'm' ? '월' : '구간'} 지출 지도 <span class="muted small">상위 10개 분류 · 만원</span></h2>${heat}</section>
  <h2 class="sec-title">3. 분류별로 보기 <span class="muted small">분류를 누르면 오른쪽 소분류·가맹점이 바뀝니다</span></h2>
  <div class="grid2 wide-right">
    <section class="card"><h2>분류별 지출 <span class="muted small">${ym(r.from)}~${ym(r.to)}</span></h2>${hbars(cats, { active: cat, total })}</section>
  <section class="card">${cat ? `
      <h2>${esc(cat)} · 추이 <span class="muted small">월평균 ${won((cats.find((c) => c.name === cat)?.amount || 0) / n)}</span></h2>
      ${barChart({ labels: B.map((b) => b.label), series: [{ name: cat, values: trend, color: 'var(--c-accent)' }], height: 200, compact: true })}
      ${spendGuideNote(cat)}
      <h3 class="mt">소분류</h3>${hbars(subs)}
      <h3 class="mt">가맹점·내용 상위</h3>
      <table class="tbl"><thead><tr><th>내용</th><th class="r">횟수</th><th class="r">금액</th></tr></thead><tbody>${merchants.map((x) => `<tr><td>${esc(x.name)}</td><td class="r">${x.count}</td><td class="r">${won(x.amount)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">지출 내역이 없습니다.</p>'}</section>
  </div>
  <h2 class="sec-title">4. 무엇이 달라졌나 <span class="muted small">직전 기간 대비 늘고 줄어든 소비</span></h2>
  <section class="card"><h2>늘어난·줄어든 소비 <span class="muted small">월평균, ${cb?.half ? '기간 앞 절반 대비 뒤 절반' : '직전 같은 기간 대비'}</span></h2>${cb ? changesHtml(ch, cb.cur, cb.prev, cb.half) : changesHtml([], r, null)}</section>
  <h2 class="sec-title">5. 소비 패턴 <span class="muted small">이번 달 속도 · 요일 · 1년 전</span></h2>
  <div class="grid2">
    <section class="card"><h2>이번 달 소비 속도 <span class="muted small">현재 기준 · ${monthLabel(curM)}</span></h2>
      ${lineChart({ labels: Array.from({ length: 31 }, (_, i) => `${i + 1}일`), series: [{ name: monthLabel(curM), values: curCum.map((x, i) => (i < lastDay ? x : null)), color: 'var(--c-expense)', area: true }, ...(avgCum ? [{ name: `직전 ${prevMs.length}개월 평균`, values: avgCum, color: 'var(--c-trf)', dash: true }] : [])], height: 220, compact: true })}
      ${avgCum ? `<p class="note ${paceDiff > 0 ? 'warn' : ''}">${lastDay}일까지 ${won(curCum[lastDay - 1])} · 평소 같은 날보다 <b>${sMan(paceDiff)}원</b>. 평소 한 달 전체는 약 ${man(avgCum[30])}원.</p>` : ''}</section>
    <section class="card"><h2>요일별 평균 지출 <span class="muted small">주당 · 결제일 기준</span></h2>${barChart({ labels: ['일', '월', '화', '수', '목', '금', '토'], series: [{ name: '요일 평균', values: wd.map((x) => x / weeks), color: 'var(--c-accent)' }], height: 200, compact: true })}</section>
  </div>
    ${yoy.length ? `<section class="card"><h2>1년 전 같은 기간 대비 <span class="muted small">${ym(r.from)}~${ym(r.to)} vs 1년 전</span></h2>${signedBars(yoy.map((x) => ({ name: x.name, value: x.value })), { invert: true })}</section>`
    : '<section class="card"><h2>1년 전 같은 기간 대비</h2><p class="muted">12개월 이하 기간에서 1년 전 가계부가 있을 때 보입니다.</p></section>'}
`;
  el.querySelector('.grid2.wide-right .hbars').onclick = (e) => { const b = e.target.closest('.hbar'); if (b) { S.ui.cat = b.dataset.name; renderApp(); } };
  bindSpendTrends();
  if ($('#go-guide')) $('#go-guide').onclick = (e) => { S.ui.gCat = e.target.dataset.g; go('check', 'guide'); };
}

// ───────── 투자: 원금·평가액 추이(선) + 순입금(막대) + 손익 ─────────
/** 월별 외부 순입금: 증권사 PDF가 있으면 그 값, 없으면 편한가계부 투자 이체 */
function investFlows() {
  const st = S.store;
  if (st.broker.rows.length) {
    const A = brokerAnalysis();
    const m = {};
    for (const [k, a] of Object.entries(A.months)) m[k] = a.inExt - a.outExt;
    const ks = Object.keys(A.months).sort();
    return { src: '증권사 PDF(외부 순입금)', by: m, from: ks[0], to: ks.at(-1), realized: Object.fromEntries(Object.entries(A.months).map(([k, a]) => [k, a.realized])), partial: true };
  }
  const months = [...new Set(st.transactions.map((t) => t.month))].sort();
  if (!months.length) return null;
  const kw = st.settings.investKeywords;
  const by = Object.fromEntries(months.map((mm) => [mm, investmentTransfers(st.transactions, mm, kw).reduce((s, t) => s + t.amount, 0)]));
  return { src: '편한가계부 투자 이체(입금 방향 구분 없음)', by, from: months[0], to: months.at(-1), realized: null };
}
/** 증권사 PDF 계좌 범위의 평가 시계열: 뱅샐 보유 종목(해당 증권사) + PDF 월말 예수금 */
function pdfScopeSeries() {
  const b = S.store.broker;
  const accts = [...new Set(b.rows.map((x) => x.acct))];
  const rx = accts.map((a) => (a.startsWith('kiwoom') ? /키움/ : a.startsWith('mirae') ? /미래에셋/ : a.startsWith('meritz') ? /메리츠/ : null)).filter(Boolean);
  const cashAt = (m) => accts.reduce((s, a) => s + ([...b.rows].filter((x) => x.acct === a && x.bal != null && x.d.slice(0, 7) <= m).at(-1)?.bal || 0), 0);
  const firstOf = Object.fromEntries(accts.map((a) => [a, b.rows.find((x) => x.acct === a)?.d.slice(0, 7)]));
  return snapSummaries().filter(({ sum }) => accts.every((a) => firstOf[a] && sum.month >= firstOf[a])).map(({ snap, sum }) => {
    const hs = snap.holdings.filter((h) => rx.some((r) => r.test(h.broker || '')));
    const stock = hs.reduce((s, h) => s + h.value, 0), cash = cashAt(sum.month);
    return { label: sum.month, stock, cash, value: stock + cash, principal: hs.reduce((s, h) => s + h.principal, 0) + cash, src: '뱅샐+PDF' };
  });
}
const hasPair0 = (w) => !!(w.end && w.base && w.base !== w.end);
function investPeriodHtml() {
  const hasPdf = S.store.broker.rows.length > 0;
  const scope = hasPdf && S.ui.invScope !== 'all' ? 'pdf' : 'all';
  const ser = scope === 'pdf' ? pdfScopeSeries() : investSeries();
  const fl = investFlows();
  const flowOk = fl && !fl.src.startsWith('편한가계부') && scope === 'pdf';
  const avail = [...new Set([...ser.map((p) => p.label), ...(fl ? Object.keys(fl.by) : [])])].sort();
  const r = periodRange('invest', avail, { def: 'all' });
  if (r.empty) return '';
  const scopeSeg = hasPdf ? `<div class="row wrap mb-s"><span class="pbar-k">범위</span><div class="seg sm" id="inv-scope"><button data-sc="pdf" class="${scope === 'pdf' ? 'on' : ''}">증권사 PDF 계좌(키움·미래에셋)</button><button data-sc="all" class="${scope === 'all' ? 'on' : ''}">전체 증권사(뱅샐)</button></div>
    <span class="muted small">${scope === 'pdf' ? '입출금·예수금까지 같은 범위라 입금 효과를 뺀 손익을 계산합니다.' : '다른 증권사 입출금 자료가 없어 입금 효과를 뺀 손익은 계산하지 않습니다.'}</span></div>` : '';
  const w = pointWindow(ser, r, (p) => p.label);
  const B = bucketsOf(r.months, r.unit);
  const labels = B.map((b) => b.label);
  const pointAt = (b) => [...ser].reverse().find((p) => b.months.includes(p.label));
  const flowOf = (b) => (fl ? b.months.reduce((s, m) => s + (fl.by[m] ?? 0), 0) : null);
  const inCov = (m) => fl && m >= fl.from && m <= fl.to;
  // 순투입원금(추정): 기간 시작 총투자자산 + 이후 누적 순입금
  let cumNet = 0;
  const baseTotal = w.base?.value ?? null;
  const netLine = B.map((b) => {
    if (baseTotal == null || !fl || (w.base && b.months.at(-1) < w.base.label)) return null;
    cumNet += b.months.filter((m) => !w.base || m > w.base.label).reduce((s, m) => s + (fl.by[m] || 0), 0);
    return baseTotal + cumNet;
  });
  const lines = [
    { name: '총투자자산(예수금 포함)', values: B.map((b) => pointAt(b)?.value ?? null), color: 'var(--c-income)', area: true },
    { name: '주식 평가금액', values: B.map((b) => pointAt(b)?.stock ?? null), color: 'var(--c-accent)' },
    { name: '매입원금(뱅샐)', values: B.map((b) => pointAt(b)?.principal ?? null), color: 'var(--c-trf)', dash: true },
  ];
  if (flowOk && baseTotal != null) lines.push({ name: '시작 자산 + 누적 순입금', values: netLine, color: '#b7791f', dash: true, span: true });
  lines.forEach((l) => { l.span = true; });
  const bars = fl ? [{ name: fl.src.startsWith('편한가계부') ? '투자 이체' : '외부 순입금', values: B.map((b) => (b.months.some(inCov) ? flowOf(b) : null)), color: 'var(--c-trf)', signColor: 'var(--c-expense)' }] : [];
  // 손익: 실현(증권사 PDF), 총손익(연속 스냅샷과 순입금이 모두 있는 달만)
  const realized = B.map((b) => (fl?.realized && b.months.some(inCov) ? b.months.reduce((s, m) => s + (fl.realized[m] || 0), 0) : null));
  const totalPL = B.map((b, i) => {
    const cur = pointAt(b), prevP = i ? pointAt(B[i - 1]) : w.base && w.base !== cur ? w.base : null;
    if (!cur || !prevP || !flowOk) return null;
    const ms = r.months.filter((m) => m > prevP.label && m <= cur.label);
    if (!ms.every(inCov)) return null;
    return cur.value - prevP.value - ms.reduce((s, m) => s + (fl.by[m] || 0), 0);
  });
  const missR = realized.filter((x) => x == null).length, missT = totalPL.filter((x) => x == null).length;
  const cumR = realized.reduce((a, v, i) => [...a, v == null ? (a[i - 1] ?? null) : (a[i - 1] || 0) + v], []);
  const sumR = realized.reduce((s, v) => s + (v || 0), 0);
  const periodPL = w.base && w.end && w.base !== w.end && flowOk && r.months.filter((m) => m > w.base.label && m <= w.end.label).every(inCov)
    ? w.end.value - w.base.value - r.months.filter((m) => m > w.base.label && m <= w.end.label).reduce((s, m) => s + (fl.by[m] || 0), 0) : null;
  const netIn = fl ? r.months.reduce((s, m) => s + (inCov(m) ? fl.by[m] || 0 : 0), 0) : null;
  const hasPair = !!(w.end && w.base && w.base !== w.end);
  // 시작 평가 기록이 없어도, 확인된 입금이 있으면 '평가 − 입금'을 잠정 손익으로 보여 준다(증권사 PDF 범위일 때만)
  const provPL = !hasPair && w.end && flowOk && netIn ? w.end.value - netIn : null;
  // 숫자마다 실제로 쓴 자료 구간이 다르므로(평가 기록=뱅샐 스냅샷, 입출금·실현손익=증권사 PDF) 한눈에 보이게 표로 알려 준다
  const covFrom = fl ? (fl.from > r.from ? fl.from : r.from) : null, covTo = fl ? (fl.to < r.to ? fl.to : r.to) : null;
  const covOk = fl && covFrom <= covTo;
  const fitFrom = w.base && flowOk ? (w.base.label > (fl?.from || '') ? w.base.label : fl.from) : null, fitTo = w.end && flowOk ? (w.end.label < (fl?.to || '9999') ? w.end.label : fl.to) : null;
  const basisRows = [
    ['총투자자산 변화', hasPair0(w) ? `${ym(w.base.label)} → ${ym(w.end.label)} (뱅샐 평가 기록)` : w.end ? `${ym(w.end.label)} 한 시점만 있음` : '평가 기록 없음'],
    [fl?.src.startsWith('편한가계부') ? '투자 이체 합계' : '외부 순입금', covOk ? `${ym(covFrom)} ~ ${ym(covTo)} (${esc(fl.src)})${covFrom > r.from || covTo < r.to ? ' · 선택 기간보다 짧음' : ''}` : '선택 기간 안에 입출금 자료 없음'],
    ['실현손익', fl?.realized ? (covOk ? `${ym(covFrom)} ~ ${ym(covTo)} (증권사 PDF)` : '선택 기간 안에 PDF 자료 없음') : '증권사 PDF 없음'],
  ];
  const basisBox = `<details class="card basis-box" ${S.ui.invBasisOpen === false ? '' : 'open'}><summary>이 화면의 숫자가 쓴 자료 구간 <span class="muted small">선택 기간 ${ymFull(r.from)} ~ ${ymFull(r.to)}와 다를 수 있습니다</span></summary>
    <table class="tbl"><tbody>${basisRows.map(([a, b]) => `<tr><td class="nowrap"><b>${a}</b></td><td>${b}</td></tr>`).join('')}</tbody></table>
    ${fitFrom && fitTo && fitFrom <= fitTo && (fitFrom !== r.from || fitTo !== r.to) ? `<div class="row"><button class="primary" id="inv-fit" data-f="${fitFrom}" data-t="${fitTo}">모든 숫자가 같은 구간이 되도록 ${ym(fitFrom)} ~ ${ym(fitTo)}로 맞추기</button><span class="muted small">평가 기록과 입출금 자료가 모두 있는 구간입니다.</span></div>` : ''}</details>`;
  return `${periodBar(r, { what: '투자' })}${scopeSeg}${basisBox}
  <section class="kpis">
    ${hasPair ? `<div class="kpi"><div class="k-label">총투자자산 변화</div><div class="k-val ${tone(w.end.value - w.base.value)}">${sMan(w.end.value - w.base.value)}원</div><span class="delta">${ym(w.base.label)} ${man(w.base.value)} → ${ym(w.end.label)} ${man(w.end.value)}</span></div>`
      : w.end ? `<div class="kpi"><div class="k-label">총투자자산 (${ym(w.end.label)} 평가)</div><div class="k-val">${man(w.end.value)}원</div><span class="delta">기간 시작 평가 기록이 없어 '변화'는 계산하지 못했습니다${netIn ? ` · 확인된 입금 ${sMan(netIn)}원은 아래 카드` : ''}</span></div>`
      : '<div class="kpi"><div class="k-label">총투자자산 변화</div><div class="k-val">미확보</div><span class="delta">기간 안 평가 기록 없음</span></div>'}
    <div class="kpi"><div class="k-label">${fl?.src.startsWith('편한가계부') ? '투자 이체 합계' : '외부 순입금'}</div><div class="k-val">${netIn == null ? '미확보' : `${sMan(netIn)}원`}</div><span class="delta">${fl ? esc(fl.src) : '입출금 자료 없음'}</span></div>
    ${periodPL != null ? `<div class="kpi"><div class="k-label">기간 투자손익 (입금 효과 제외)</div><div class="k-val ${tone(periodPL)}">${sMan(periodPL)}원</div><span class="delta">종료 − 시작 − 순입금 · ${ym(w.base.label)}~${ym(w.end.label)}</span></div>`
      : provPL != null ? `<div class="kpi"><div class="k-label">잠정 손익 (평가 − 확인된 입금)</div><div class="k-val ${tone(provPL)}">${sMan(provPL)}원</div><span class="delta">${ym(w.end.label)} 평가 ${man(w.end.value)} − 확인된 입금 ${man(netIn)} · 입금 이전에 있던 자산은 0으로 본 값(${ym(fl.from)}~ 자료)</span></div>`
      : `<div class="kpi"><div class="k-label">기간 투자손익 (입금 효과 제외)</div><div class="k-val">미확보</div><span class="delta">종료 − 시작 − 순입금${flowOk ? ' · 기간 안 평가 시점이 2개 이상 필요' : ' · 이 범위는 입출금 자료가 없어 계산 안 함'}</span></div>`}
    <div class="kpi"><div class="k-label">실현손익 (증권사 PDF)</div><div class="k-val ${tone(fl?.realized ? sumR : null)}">${fl?.realized ? `${sMan(sumR)}원` : '미확보'}</div><span class="delta">${fl?.realized ? `PDF 반영 ${ym(fl.from)}~${ym(fl.to)}` : '증권사 거래내역 PDF를 넣으면 계산'}</span></div>
  </section>
  <section class="card"><h2>투자자산·원금·순입금 추이 <span class="muted small">선은 왼쪽 축, 막대는 오른쪽 축 · 범례를 눌러 켜고 끄기</span></h2>
    ${comboChart({ labels, lines, bars })}
    <p class="muted small">총투자자산이 '시작 자산 + 누적 순입금' 선보다 위면 그만큼이 투자로 번 돈, 아래면 투자로 잃은 돈입니다. 평가 기록은 뱅샐 스냅샷(과거는 자산현황 시트)이 있는 달만 점으로 찍힙니다.</p>
  </section>
  <section class="card"><h2>손익 흐름</h2>
    ${comboChart({ labels, bars: [{ name: '실현손익', values: realized, color: 'var(--c-income)', signColor: 'var(--c-expense)' }, { name: '총투자손익(평가 포함)', values: totalPL, color: 'var(--c-accent)', signColor: '#d98a72' }], lines: [{ name: '누적 실현손익', values: cumR, color: 'var(--brand)' }], barAxis: 'left' })}
    <p class="muted small">${missR ? `실현손익 미확보 구간 ${missR}개(증권사 PDF가 없는 기간·증권사). ` : ''}${missT ? `총투자손익 미확보 구간 ${missT}개(앞뒤 평가 기록이나 순입금 자료가 없는 구간). ` : ''}미확보는 0이 아니라 빈칸으로 둡니다.</p>
  </section>`;
}

// ───────── 투자 요약(기간 분석 중심) + 상세 창 ─────────
function viewInvestSummary(el, months, { bangsal = false } = {}) {
  const list = snapSummaries();
  const monthly = bangsal ? '' : investSummaryHtml();
  const period = list.length ? investPeriodHtml() : '';
  if (!period && !list.length && !monthly) {
    el.innerHTML = '<section class="card"><h2>투자 데이터가 아직 없습니다</h2><p class="muted">뱅크샐러드 파일을 넣으면 투자 자산 흐름과 보유 현황이 나옵니다. <b>설정 → 데이터</b>에서 넣을 수 있습니다.</p></section>';
    return;
  }
  let now = '';
  if (list.length && !monthly) {
    const { snap, sum } = list.at(-1), H = snap.holdings;
    const brokers = holdingsBy(H, (h) => h.broker), top = holdingsBy(H, (h) => h.name).slice(0, 5);
    const chip = (spec, t, v, g, p) => `<button type="button" class="chip-card" ${dAttr(spec)}><span class="cc-t">${esc(t)}</span><span class="cc-v">${man(v)}원</span><span class="cc-s ${tone(g)}">${sMan(g)} (${sPct(p)})</span></button>`;
    now = `<h2 class="sec-title">지금 보유 현황 <span class="muted small">${monthLabel(sum.month)} 기준 · 눌러서 상세 보기</span></h2>
      <h3 class="mini">증권사별</h3><div class="chips">${brokers.map((b) => chip(`inv-broker|${b.name}`, `${b.name} · ${b.count}종목`, b.value, b.gain, b.pct)).join('') || '<span class="muted">없음</span>'}</div>
      <h3 class="mini">비중 상위 종목</h3><div class="chips">${top.map((t) => chip(`inv-stock|${t.name}`, t.name, t.value, t.gain, t.pct)).join('') || '<span class="muted">없음</span>'}</div>`;
  }
  const old = period ? `<details class="card" ${monthly ? '' : 'open'}><summary>뱅샐 스냅샷 기준 기간 분석 <span class="muted small">이전 방식 · 뱅샐에 잡힌 전체 증권사</span></summary>
    ${period}<p class="muted small">${whyBtn('invperiod', '투자손익 계산 방식')}</p></details>` : '';
  el.innerHTML = `${monthly}
    ${monthly ? old : `${basisNote('위 숫자는 고른 기간 동안의 변화입니다. 입금으로 늘어난 돈과 투자로 번 돈을 나눠서 봅니다.')}${period || '<section class="card"><p class="muted">기간 안의 평가 기록이 없습니다. 기간을 넓혀 보세요.</p></section>'}${period ? `<p class="muted small">${whyBtn('invperiod', '투자손익 계산 방식')}</p>` : ''}`}
    ${now}
    <h2 class="sec-title">상세 내역</h2>
    <div class="row wrap"><button class="ghost" ${dAttr('inv-holdings|')}>보유 종목 전체</button><button class="ghost" ${dAttr('inv-flows|')}>투자 이체 내역(월별)</button></div>
    ${linkRow('stockKR', '국내')}${linkRow('stockUS', '해외')}${linkRow('coin', '코인')}`;
  bindInvestMonth();
  const fit = $('#inv-fit');
  if (fit) fit.onclick = async () => { await setPeriod('invest', { p: 'custom', from: fit.dataset.f, to: fit.dataset.t }); renderApp(); };
  const isc = $('#inv-scope');
  if (isc) isc.onclick = (e) => { const b = e.target.closest('[data-sc]'); if (b) { S.ui.invScope = b.dataset.sc; renderApp(); } };
}
const holdTbl = (rows, { stock = false } = {}) => `<div class="scroll"><table class="tbl num"><thead><tr><th>${stock ? '증권사' : '종목'}</th><th>원금</th><th>평가</th><th>손익</th><th>수익률</th></tr></thead><tbody>${rows.map((h) => `<tr ${stock ? '' : dAttr(`inv-stock|${h.name}`)}><td>${esc(stock ? h.broker : h.name)}</td><td>${man(h.principal)}</td><td>${man(h.value)}</td><td class="${tone(h.value - h.principal)}">${sMan(h.value - h.principal)}</td><td class="${tone(h.returnPct)}">${sPct(h.returnPct)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">없음</td></tr>'}</tbody></table></div>`;
const holdSum = (hs) => { const p = hs.reduce((a, h) => a + h.principal, 0), v = hs.reduce((a, h) => a + h.value, 0); return `<section class="kpis"><div class="kpi"><div class="k-label">평가금액</div><div class="k-val">${man(v)}원</div></div><div class="kpi"><div class="k-label">평가손익</div><div class="k-val ${tone(v - p)}">${sMan(v - p)}원</div><span class="delta">${sPct(p ? (v / p - 1) * 100 : null)} · 원금 ${man(p)}</span></div></section>`; };
const latestSnap = () => snapSummaries().at(-1);
DETAIL['inv-broker'] = (name) => {
  const L = latestSnap(); if (!L) return null;
  const hs = L.snap.holdings.filter((h) => h.broker === name).sort((a, b) => b.value - a.value);
  return { title: `${name} 보유 종목`, html: `<p class="muted small">${monthLabel(L.sum.month)} 스냅샷 기준 · 종목을 누르면 계좌별 상세</p>${holdSum(hs)}${holdTbl(hs)}` };
};
DETAIL['inv-stock'] = (name) => {
  const L = latestSnap(); if (!L) return null;
  const hs = L.snap.holdings.filter((h) => h.name === name).sort((a, b) => b.value - a.value);
  const tot = L.snap.holdings.reduce((a, h) => a + h.value, 0) || 1, v = hs.reduce((a, h) => a + h.value, 0);
  return { title: name, html: `<p class="muted small">전체 투자 종목 중 비중 ${pct((v / tot) * 100)} · ${hs.length}개 계좌에 보유</p>${holdSum(hs)}${holdTbl(hs, { stock: true })}` };
};
DETAIL['inv-holdings'] = () => {
  const L = latestSnap(); if (!L) return null;
  const hs = holdingsBy(L.snap.holdings, (h) => h.name).map((m) => ({ name: m.name, principal: m.principal, value: m.value, returnPct: m.pct }));
  return { title: `보유 종목 전체 (${hs.length}종목)`, html: `<p class="muted small">${monthLabel(L.sum.month)} 스냅샷 기준 · 여러 계좌는 합산했습니다. 종목을 누르면 계좌별 상세. 필터·정렬은 '보유·구성' 탭의 표를 쓰세요.</p>${holdSum(L.snap.holdings)}${holdTbl(hs)}` };
};
DETAIL['inv-flows'] = (m) => {
  const st = S.store, months = [...new Set(st.transactions.map((t) => t.month))].sort();
  if (!months.length) return { title: '투자 이체 내역', html: '<p class="muted">편한가계부 데이터가 없습니다.</p>' };
  const cur = m && months.includes(m) ? m : months.at(-1);
  const rows = investmentTransfers(st.transactions, cur, st.settings.investKeywords);
  const chips = months.slice(-12).map((x) => `<button type="button" class="${x === cur ? 'on' : ''}" ${dAttr(`inv-flows|${x}`).replace(' tabindex="0" role="button"', '')}>${+x.slice(5)}월</button>`).join('');
  return { title: `투자 이체 내역 · ${monthLabel(cur)}`, html: `<div class="seg wrap">${chips}</div><p class="small">합계 <b>${won(rows.reduce((a, t) => a + t.amount, 0))}</b> · ${rows.length}건 · 편한가계부 기준(입금·출금 방향 구분 없음)</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>날짜</th><th>출발 계좌</th><th>대상</th><th>내용</th><th class="r">금액</th></tr></thead><tbody>${rows.map((t) => `<tr><td class="nowrap">${t.date.slice(0, 10)}</td><td>${esc(t.asset)}</td><td>${esc(t.category)}</td><td>${esc(t.description)}</td><td class="r nowrap">${won(t.amount)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">이 달에는 없습니다.</td></tr>'}</tbody></table></div>` };
};

// ───────── 투자: 보유 종목 필터·정렬 ─────────
const H_COLS = [['name', '종목', 's'], ['broker', '증권사', 's'], ['qty', '수량', 'n'], ['avg', '평균 단가', 'n'], ['principal', '매입금액', 'n'], ['value', '평가금액', 'n'], ['gain', '평가손익', 'n'], ['pct', '수익률', 'n'], ['w', '비중', 'n']];
function holdingsRows(H, totalV) {
  const A = S.store.broker.rows.length ? brokerAnalysis() : null;
  const pos = new Map();
  if (A) for (const [k, a] of Object.entries(A.accts)) for (const p of a.positions) { const key = `${k.split(':')[0]}|${normName(p.name)}`; const o = pos.get(key) || { qty: 0, cost: 0 }; o.qty += p.qty; o.cost += p.cost; pos.set(key, o); }
  const bk = (b) => (/키움/.test(b) ? 'kiwoom' : /미래/.test(b) ? 'mirae' : /메리츠/.test(b) ? 'meritz' : null);
  return H.map((h) => {
    const p = bk(h.broker) && pos.get(`${bk(h.broker)}|${normName(h.name)}`);
    return { ...h, gain: h.value - h.principal, pct: h.returnPct, w: (h.value / (totalV || 1)) * 100, qty: p ? p.qty : null, avg: p && p.qty ? p.cost / p.qty : null, type: h.kind || '기타' };
  });
}
function holdingsTableHtml(H, totalV) {
  const f = (S.ui.hf ||= { q: '', broker: '', type: '', pl: '', merge: false });
  const so = (S.ui.hs ||= { k: 'value', dir: -1 });
  let rows = holdingsRows(H, totalV);
  if (f.merge) {
    const m = new Map();
    for (const x of rows) {
      const o = m.get(x.name) || { ...x, broker: '', brokers: [], principal: 0, value: 0, qty: 0, cost: 0, qtyKnown: true };
      o.brokers.push(x.broker); o.principal += x.principal; o.value += x.value;
      if (x.qty == null) o.qtyKnown = false; else { o.qty += x.qty; o.cost += (x.avg || 0) * x.qty; }
      m.set(x.name, o);
    }
    rows = [...m.values()].map((o) => ({ ...o, broker: `${o.brokers.length}곳`, gain: o.value - o.principal, pct: o.principal ? (o.value / o.principal - 1) * 100 : null, w: (o.value / (totalV || 1)) * 100, qty: o.qtyKnown ? o.qty : null, avg: o.qtyKnown && o.qty ? o.cost / o.qty : null }));
  }
  const brokers = [...new Set(H.map((h) => h.broker))].sort(), types = [...new Set(H.map((h) => h.kind || '기타'))].sort();
  const q = f.q.trim().toLowerCase();
  const shown = rows.filter((x) => (!q || x.name.toLowerCase().includes(q)) && (!f.broker || (f.merge ? x.brokers.includes(f.broker) : x.broker === f.broker)) && (!f.type || x.type === f.type) && (!f.pl || (f.pl === 'win' ? x.gain > 0 : x.gain < 0)));
  shown.sort((a, b) => { const va = a[so.k], vb = b[so.k]; if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1; return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * so.dir; });
  const T = shown.reduce((s, x) => ({ p: s.p + x.principal, v: s.v + x.value }), { p: 0, v: 0 });
  const na = '<span class="muted small">미확보</span>';
  return `<section class="card flush" id="hold-card">
    <div class="pad"><div class="row between wrap"><h2>보유 종목 <span class="muted small">${shown.length}/${rows.length}${f.merge ? '종목(통합)' : '건'}</span></h2>
      <div class="seg sm" id="h-merge"><button data-merge="0" class="${f.merge ? '' : 'on'}">증권사별</button><button data-merge="1" class="${f.merge ? 'on' : ''}">종목 통합</button></div></div>
      <div class="filters">
        <input type="search" id="hf-q" placeholder="종목명 검색" value="${esc(f.q)}">
        <select id="hf-broker"><option value="">모든 증권사</option>${brokers.map((b) => `<option ${f.broker === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>
        <select id="hf-type"><option value="">모든 유형</option>${types.map((t) => `<option ${f.type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
        <select id="hf-pl"><option value="">수익·손실 전체</option><option value="win" ${f.pl === 'win' ? 'selected' : ''}>수익 종목</option><option value="lose" ${f.pl === 'lose' ? 'selected' : ''}>손실 종목</option></select>
        ${f.q || f.broker || f.type || f.pl ? '<button class="link" id="hf-clear">필터 지우기</button>' : ''}
      </div>
      <p class="small">필터 결과 매입 <b>${man(T.p)}</b> · 평가 <b>${man(T.v)}</b> · 평가손익 <b class="${tone(T.v - T.p)}">${sMan(T.v - T.p)}</b> (${sPct(T.p ? (T.v / T.p - 1) * 100 : null)}) · 비중 ${pct((T.v / (totalV || 1)) * 100)}</p></div>
    <div class="scroll"><table class="tbl sortable"><thead><tr>${H_COLS.map(([k, l, t]) => `<th class="${t === 'n' ? 'r' : ''}" data-hk="${k}">${l}${so.k === k ? (so.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead>
    <tbody>${shown.map((h) => `<tr><td>${esc(h.name)}<div class="muted small">${esc(h.type)}</div></td><td class="nowrap muted">${esc(h.broker)}</td><td class="r">${h.qty == null ? na : nf.format(h.qty)}</td><td class="r nowrap">${h.avg == null ? na : nf.format(Math.round(h.avg))}</td><td class="r nowrap">${won(h.principal)}</td><td class="r nowrap">${won(h.value)}</td><td class="r nowrap ${tone(h.gain)}">${sMan(h.gain)}</td><td class="r nowrap ${tone(h.pct)}">${sPct(h.pct)}</td><td class="r">${pct(h.w)}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">조건에 맞는 종목이 없습니다.</td></tr>'}</tbody></table></div>
    <p class="muted small pad0">수량·평균 단가는 증권사 거래내역 PDF가 있는 키움·미래에셋 계좌만 표시합니다(나머지는 뱅샐에 없는 정보라 미확보). 열 제목을 누르면 정렬됩니다.</p>
  </section>`;
}
function bindHoldings() {
  const card = $('#hold-card');
  if (!card) return;
  const f = S.ui.hf;
  let tmr;
  $('#hf-q').oninput = (e) => { clearTimeout(tmr); tmr = setTimeout(() => { f.q = e.target.value; renderApp(); const i = $('#hf-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 300); };
  $('#hf-broker').onchange = (e) => { f.broker = e.target.value; renderApp(); };
  $('#hf-type').onchange = (e) => { f.type = e.target.value; renderApp(); };
  $('#hf-pl').onchange = (e) => { f.pl = e.target.value; renderApp(); };
  if ($('#hf-clear')) $('#hf-clear').onclick = () => { Object.assign(f, { q: '', broker: '', type: '', pl: '' }); renderApp(); };
  $('#h-merge').onclick = (e) => { const b = e.target.closest('[data-merge]'); if (b) { f.merge = b.dataset.merge === '1'; renderApp(); } };
  card.querySelector('thead').onclick = (e) => {
    const th = e.target.closest('[data-hk]');
    if (!th) return;
    const k = th.dataset.hk, so = S.ui.hs;
    so.dir = so.k === k ? -so.dir : H_COLS.find((c) => c[0] === k)[2] === 's' ? 1 : -1;
    so.k = k;
    renderApp();
  };
}

// ───────── 시장 지표 (GitHub Actions가 모은 data/market.json) ─────────
const MK_RANGES = [['wtd', '이번 주'], ['mtd', '이번 달'], ['ytd', '올해'], ['1y', '최근 1년'], ['3y', '3년'], ['5y', '5년'], ['all', '전체']];
function marketUrls() {
  const h = location.hostname, seg = location.pathname.split('/').filter(Boolean)[0];
  const out = [];
  if (h.endsWith('github.io') && seg) out.push(`https://raw.githubusercontent.com/${h.split('.')[0]}/${seg}/main/data/market.json`);
  out.push(new URL('./data/market.json', location.href).href);
  return out;
}
async function loadMarket(force = false) {
  const M = (S.market ||= { status: 'idle' });
  if (!force && (M.status === 'loading' || (M.status === 'ok' && Date.now() - M.at < 10 * 60e3))) return;
  M.status = 'loading';
  try { const c = JSON.parse(localStorage.getItem('sa-market') || 'null'); if (c && !M.data) M.data = c; } catch { /* 저장소를 못 쓰는 환경 */ }
  for (const u of marketUrls()) {
    try {
      const res = await fetch(`${u}?t=${Math.floor(Date.now() / 300e3)}`, { cache: 'no-store' });
      if (!res.ok) continue;
      const js = await res.json();
      if (!js?.items) continue;
      M.data = js; M.status = 'ok'; M.at = Date.now(); M.err = null;
      try { localStorage.setItem('sa-market', JSON.stringify(js)); } catch { /* 용량 부족 등 */ }
      return;
    } catch (e) { M.err = e.message; }
  }
  M.status = M.data ? 'stale' : 'error';
}
function rangeStart(last, k) {
  const d = new Date(last + 'T00:00:00Z');
  const iso = (x) => x.toISOString().slice(0, 10);
  if (k === 'wtd') { const w = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - w); return iso(d); }
  if (k === 'mtd') return `${last.slice(0, 7)}-01`;
  if (k === 'ytd') return `${last.slice(0, 4)}-01-01`;
  if (k === 'all') return '0000';
  const yrs = { '1y': 1, '3y': 3, '5y': 5 }[k];
  d.setUTCFullYear(d.getUTCFullYear() - yrs); return iso(d);
}
function fmtMk(v, unit) { if (v == null) return '-'; const a = Math.abs(v); return unit === '%' ? `${v.toFixed(2)}%` : `${unit === '$' ? '$' : ''}${a >= 1000 ? nf.format(Math.round(v * 100) / 100) : v.toFixed(2)}${unit === '원' ? '원' : ''}`; }
function sparkSvg(pts, up) {
  if (pts.length < 2) return '<p class="muted small">기간 안 데이터가 부족합니다.</p>';
  const W = 300, H = 70, vs = pts.map((p) => p[1]), lo = Math.min(...vs), hi = Math.max(...vs);
  const x = (i) => (i / (pts.length - 1)) * W, y = (v) => H - 4 - ((v - lo) / (hi - lo || 1)) * (H - 8);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const c = up ? 'var(--c-income)' : 'var(--c-expense)';
  return `<svg viewBox="0 0 ${W} ${H}" class="spark" preserveAspectRatio="none"><path d="${d}L${W},${H}L0,${H}Z" fill="${c}" opacity=".10"/><path d="${d}" fill="none" stroke="${c}" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>`;
}
function marketCards(groups) {
  const M = S.market || {};
  const rk = MK_RANGES.some(([k]) => k === S.ui.mkRange) ? S.ui.mkRange : 'ytd';
  const head = `<div class="row between wrap mb-s"><div class="seg sm" id="mk-range">${MK_RANGES.map(([k, l]) => `<button data-mk="${k}" class="${k === rk ? 'on' : ''}">${l}</button>`).join('')}</div>
    <span class="muted small">${M.data ? `수집 ${esc(new Date(M.data.fetchedAt).toLocaleString('ko-KR'))} · ${esc(M.data.source || '')}` : ''}${M.status === 'loading' ? ' · 불러오는 중…' : ''}${M.status === 'stale' ? ' · <span class="warn">최신 파일을 받지 못해 이 기기에 저장된 값 표시</span>' : ''} <button class="link" id="mk-reload">새로고침</button></span></div>`;
  if (!M.data) {
    return `${head}<section class="card"><h2>시장 데이터 미확보</h2><p class="muted">${M.status === 'loading' ? '불러오는 중입니다.' : '시장 지표 파일(data/market.json)을 받지 못했습니다. 저장소에 자동 수집이 아직 켜져 있지 않거나 인터넷 연결이 없습니다. 임의 값은 표시하지 않습니다.'}</p></section>`;
  }
  const items = Object.entries(M.data.items || {});
  return head + groups.map((g) => {
    const list = items.filter(([, it]) => it.group === g);
    if (!list.length) return '';
    return `<h2 class="sec-title">${g}</h2><div class="mk-grid">${list.map(([sym, it]) => {
      if (!it.series?.length) return `<section class="card mk"><h3>${esc(it.name)}</h3><p class="warn small">미확보${it.error ? ` · ${esc(it.error.slice(0, 60))}` : ''}</p></section>`;
      const [ld, lv] = it.last, pv = it.prev?.[1];
      const ch = pv ? lv - pv : null, chp = pv ? (lv / pv - 1) * 100 : null;
      const start = rangeStart(ld, rk);
      const before = it.series.filter((p) => p[0] < start).at(-1);
      const pts = [...(before ? [before] : []), ...it.series.filter((p) => p[0] >= start)];
      const rch = pts.length > 1 ? (pts.at(-1)[1] / pts[0][1] - 1) * 100 : null;
      const age = Math.round((Date.now() - Date.parse(ld)) / 864e5);
      return `<section class="card mk"><div class="row between"><h3>${esc(it.name)}</h3><span class="muted small">${esc(sym)}</span></div>
        <div class="mk-v">${fmtMk(lv, it.unit)}</div>
        <div class="small ${tone(ch)}">${ch == null ? '' : `전일 대비 ${ch > 0 ? '+' : ch < 0 ? '−' : ''}${fmtMk(Math.abs(ch), it.unit === '%' ? '%p' : it.unit)} (${sPct(chp, 2)})`}</div>
        <div class="muted small">마지막 거래일 ${ld}${age > 4 ? ` · <span class="warn">${age}일 전 값</span>` : ''}${it.error ? ' · <span class="warn">최근 수집 실패</span>' : ''}</div>
        ${sparkSvg(pts, (rch ?? 0) >= 0)}
        <div class="small">${MK_RANGES.find((x) => x[0] === rk)[1]} <b class="${tone(rch)}">${sPct(rch, 2)}</b> <span class="muted">(${pts[0]?.[0] || '-'} 종가 대비)</span></div></section>`;
    }).join('')}</div>`;
  }).join('');
}
function bindMarket() {
  const r = $('#mk-range');
  if (r) r.onclick = (e) => { const b = e.target.closest('[data-mk]'); if (b) { S.ui.mkRange = b.dataset.mk; renderApp(); } };
  if ($('#mk-reload')) $('#mk-reload').onclick = async () => { await loadMarket(true); renderApp(); };
  if (!S.market || S.market.status === 'idle') loadMarket().then(() => { if (['invest', 'finance'].includes(S.view)) renderApp(); });
}

// ───────── 부동산·금융: 기간 추이 ─────────
function estateTrendHtml() {
  const list = snapSummaries();
  if (!list.length) return '';
  const r = periodRange('estate', list.map((x) => x.sum.month), { def: 'all' });
  const w = pointWindow(list, r, (x) => x.sum.month);
  if (!w.end) return periodBar(r, { units: true });
  const P = pointsByUnit(w.pts, r.unit, (x) => x.sum.month);
  const re = (s) => s.groups.부동산, dep = (s) => s.items.filter((i) => i.side === 'debt' && i.estate && !i.excluded).reduce((a, i) => a + i.value, 0);
  const a = w.base.sum, b = w.end.sum;
  return `${periodBar(r)}<section class="card"><h2>부동산 평가액·순자산 추이 <span class="muted small">뱅샐 스냅샷 · 받은 보증금 반영</span></h2>
    ${P.length > 1 ? comboChart({ labels: P.map((p) => p.label), lines: [{ name: '부동산 평가액', values: P.map((p) => re(p.item.sum)), color: '#8a6fb0', area: true }, { name: '부동산 순자산(평가액−받은 보증금)', values: P.map((p) => re(p.item.sum) - dep(p.item.sum)), color: 'var(--brand)' }, { name: '받은 보증금', values: P.map((p) => dep(p.item.sum)), color: 'var(--c-expense)', dash: true }] }) : '<p class="muted">기간 안 스냅샷이 하나라 추이를 그릴 수 없습니다.</p>'}
    <p class="small">${ym(a.month)} → ${ym(b.month)}: 평가액 ${sMan(re(b) - re(a))} · 순자산 ${sMan(re(b) - dep(b) - (re(a) - dep(a)))}</p></section>`;
}
function financeTrendHtml() {
  const list = snapSummaries();
  if (!list.length) return '';
  const r = periodRange('finance', list.map((x) => x.sum.month), { def: 'all' });
  const w = pointWindow(list, r, (x) => x.sum.month);
  if (!w.end) return periodBar(r);
  const P = pointsByUnit(w.pts, r.unit, (x) => x.sum.month);
  const loanBal = (x) => (x.snap.loans || []).reduce((s, l) => s + l.balance, 0);
  return `${periodBar(r)}<section class="card"><h2>대출 잔액·월 이자 추이 <span class="muted small">뱅샐 스냅샷</span></h2>
    ${P.length > 1 ? comboChart({ labels: P.map((p) => p.label), lines: [{ name: '대출 잔액', values: P.map((p) => loanBal(p.item)), color: 'var(--c-expense)' }, { name: '현금성+예적금', values: P.map((p) => p.item.sum.groups.현금성 + p.item.sum.groups.저축), color: 'var(--c-income)' }], bars: [{ name: '월 이자(추정)', values: P.map((p) => monthlyInterest(p.item.snap.loans || [])), color: '#d98a72' }] }) : '<p class="muted">기간 안 스냅샷이 하나라 추이를 그릴 수 없습니다.</p>'}
    <p class="small">${ym(w.base.sum.month)} → ${ym(w.end.sum.month)}: 대출 ${sMan(loanBal(w.end) - loanBal(w.base))} · 현금성+예적금 ${sMan(w.end.sum.groups.현금성 + w.end.sum.groups.저축 - w.base.sum.groups.현금성 - w.base.sum.groups.저축)}</p></section>`;
}

// ───────── 상세 창: 자산군 계좌 / 기간 거래 / 분류 거래 ─────────
DETAIL.grp = (g) => {
  const list = snapSummaries().map((x) => ({ ...x, sum: applyScope(x.sum) }));
  if (!list.length) return null;
  const { sum } = list.at(-1);
  const its = sum.items.filter((i) => i.side === 'asset' && i.group === g && !i.excluded && (Math.round(i.amount) !== 0 || i.manual));
  const stocks = its.filter((i) => i.kind === '종목'), rest = its.filter((i) => i.kind !== '종목').sort((a, b) => b.value - a.value);
  const tot = its.reduce((s, i) => s + i.value, 0);
  const rows = (arr) => arr.map((i) => `<tr><td>${esc(i.name)}${i.share != null && i.share < 100 ? ` <span class="pill">지분 ${i.share}%</span>` : ''}</td><td class="r nowrap">${won(i.value)}</td><td class="r">${pct(tot ? (i.value / tot) * 100 : 0)}</td></tr>`).join('');
  return { title: `${g} 구성`, html: `<p class="muted small">${monthLabel(sum.month)} 기준 · 합계 <b>${won(tot)}</b> · 지분·제외 보정 반영</p>
    <div class="scroll"><table class="tbl num"><thead><tr><th>항목</th><th class="r">반영 금액</th><th class="r">비중</th></tr></thead><tbody>${rows(rest) || ''}${stocks.length ? `<tr><td>보유 종목 ${stocks.length}개 <button class="link" data-detail="inv-holdings|">종목 보기 →</button></td><td class="r nowrap">${won(stocks.reduce((s, i) => s + i.value, 0))}</td><td class="r">${pct(tot ? (stocks.reduce((s, i) => s + i.value, 0) / tot) * 100 : 0)}</td></tr>` : ''}${!its.length ? '<tr><td colspan="3" class="muted">항목이 없습니다.</td></tr>' : ''}</tbody></table></div>
    <p class="muted small">지분·제외 보정은 설정 → 데이터 → 계좌 보정에서 바꿉니다.</p>` };
};
const txRows = (list, n = 40) => `<div class="scroll"><table class="tbl"><thead><tr><th>날짜</th><th>분류</th><th>내용</th><th class="r">금액</th></tr></thead><tbody>${list.slice(0, n).map((t) => `<tr><td class="nowrap">${t.date.slice(5, 10)}</td><td>${esc(t.category || '')}${t.subcategory ? `<div class="muted small">${esc(t.subcategory)}</div>` : ''}</td><td>${esc(t.description || '')}</td><td class="r nowrap ${t.type === '수입' ? 'pos' : ''}">${won(t.amount)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">내역이 없습니다.</td></tr>'}</tbody></table></div>${list.length > n ? `<p class="muted small">큰 순서로 ${n}건만 보입니다 (전체 ${list.length}건). 전체는 현금·소비 → 거래 내역.</p>` : ''}`;
function periodDetail(from, to, title) {
  const st = S.store, ms = (m) => m >= from && m <= to;
  const flow = monthlyCashflow(st.transactions, st.flags).filter((x) => ms(x.month));
  const sum = (k) => flow.reduce((a, x) => a + x[k], 0);
  const exp = spendingByCategory(cashTxs(st.transactions, st.flags), new Set(flow.map((x) => x.month))).slice(0, 8);
  const txs = cashTxs(st.transactions, st.flags).filter((t) => ms(t.month) && (t.type === '지출' || t.type === '수입')).sort((a, b) => b.amount - a.amount);
  return { title, html: `<section class="kpis"><div class="kpi"><div class="k-label">수입</div><div class="k-val">${man(sum('income'))}원</div></div><div class="kpi"><div class="k-label">지출</div><div class="k-val">${man(sum('expense'))}원</div></div><div class="kpi"><div class="k-label">저축</div><div class="k-val ${tone(sum('saving'))}">${sMan(sum('saving'))}원</div></div></section>
    <h3 class="mini">지출 상위 분류</h3>${hbars(exp, { total: sum('expense') })}<h3 class="mini">큰 거래</h3>${txRows(txs)}` };
}
DETAIL.month = (m) => periodDetail(m, m, monthLabel(m));
DETAIL.range = (a) => { const [f, t] = a.split('|'); return periodDetail(f, t, `${ym(f)} ~ ${ym(t)}`); };
DETAIL.cat = (a) => {
  const [f, t, ...n] = a.split('|'), name = n.join('|'), st = S.store;
  const list = cashTxs(st.transactions, st.flags).filter((x) => x.type === '지출' && x.category === name && x.month >= f && x.month <= t).sort((a, b) => b.amount - a.amount);
  const subs = [...list.reduce((m, x) => m.set(x.subcategory || '(없음)', (m.get(x.subcategory || '(없음)') || 0) + x.amount), new Map())].map(([n, amount]) => ({ name: n, amount })).sort((a, b) => b.amount - a.amount).slice(0, 8);
  const total = list.reduce((s, x) => s + x.amount, 0);
  return { title: `${name} · ${ym(f)}~${ym(t)}`, html: `<p class="small">합계 <b>${won(total)}</b> · ${list.length}건</p><h3 class="mini">소분류</h3>${hbars(subs, { total })}<h3 class="mini">큰 거래</h3>${txRows(list)}` };
};
