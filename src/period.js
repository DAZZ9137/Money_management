// 공통 분석 기간 · 공통 차트 · 메뉴별 요약 패널
// 기간 상태는 기기별(S.profile.periods)로 저장한다: 폰과 PC가 서로 다른 기간을 볼 수 있고 동기화로 덮어쓰이지 않는다.

// ───────── 기간 계산 ─────────
const PERIODS = [['1m', '1개월', 1], ['3m', '3개월', 3], ['6m', '6개월', 6], ['1y', '1년', 12], ['3y', '3년', 36], ['5y', '5년', 60], ['10y', '10년', 120], ['all', '전체', 0], ['custom', '직접', 0]];
const UNITS = [['auto', '자동'], ['m', '월별'], ['q', '분기별'], ['y', '연도별']];
const addMonths = (ym, n) => {
  let [y, m] = ym.split('-').map(Number);
  m += n;
  y += Math.floor((m - 1) / 12);
  m = ((((m - 1) % 12) + 12) % 12) + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
};
const monthsDiff = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };
const curMonth = () => today().slice(0, 7);
const ym = (m) => (m ? `${m.slice(2, 4)}.${m.slice(5, 7)}` : '-');
const ymFull = (m) => (m ? `${m.slice(0, 4)}.${m.slice(5, 7)}` : '-');

// 기본 기간은 '전체'(가계부·내역이 시작된 달 ~ 지난달). v0.11에서 기본값이 바뀌면서 예전 버전이 남긴 기간 선택은 한 번 비운다.
const PERIOD_VER = 2;
function periodState(key, def = 'all') {
  const P = ((S.profile ||= {}).periods ||= {});
  if (P.ver !== PERIOD_VER) { for (const k of Object.keys(P)) delete P[k]; P.ver = PERIOD_VER; }
  if (P.link) return (P._all ||= { p: def });
  return (P[key] ||= { p: def });
}
async function setPeriod(key, patch) {
  const st = periodState(key);
  Object.assign(st, patch);
  await DB.set(kP(), S.profile);
}
const autoUnit = (span) => (span <= 24 ? 'm' : span <= 72 ? 'q' : 'y');
/**
 * 기간 계산. avail = 데이터가 있는 월(YYYY-MM) 목록.
 * complete: 진행 중인 이번 달을 기본 제외(현금흐름처럼 한 달이 끝나야 비교가 맞는 지표)
 * 반환 { key, p, from, to, span, months[](데이터 있는 달), set, unit, dataFrom, dataTo, clipped, curExcluded, curIncluded }
 */
function periodRange(key, avail, { def = 'all', complete = false } = {}) {
  const st = periodState(key, def);
  const a = [...new Set(avail)].filter(Boolean).sort();
  const base = { key, p: st.p, unitSel: st.unit || 'auto', complete };
  if (!a.length) return { ...base, empty: true, months: [], set: new Set(), unit: 'm', span: 0 };
  let last = a.at(-1);
  let curExcluded = false;
  if (complete && last === curMonth() && !st.inclCur && a.length > 1) { last = a.at(-2); curExcluded = true; }
  let from, to = last;
  if (st.p === 'custom') {
    from = st.from || a[0];
    to = st.to || last;
    if (from > to) [from, to] = [to, from];
  } else if (st.p === 'all') from = a[0];
  else from = addMonths(last, -((PERIODS.find((x) => x[0] === st.p)?.[2] || 12) - 1));
  const months = a.filter((m) => m >= from && m <= to);
  const span = monthsDiff(from, to) + 1;
  const unit = st.unit && st.unit !== 'auto' ? st.unit : autoUnit(span);
  return { ...base, from, to, span, months, set: new Set(months), unit, dataFrom: a[0], dataTo: a.at(-1), clipped: from < a[0] || to > a.at(-1), curExcluded, curIncluded: complete && !!st.inclCur && a.at(-1) === curMonth() };
}
/** 직전 같은 길이 기간 */
function prevRange(r, avail) {
  if (!r.from) return null;
  const to = addMonths(r.from, -1), from = addMonths(r.from, -r.span);
  const months = avail.filter((m) => m >= from && m <= to);
  return months.length ? { from, to, months, set: new Set(months), span: r.span } : null;
}
/** 변화 비교 기준: 직전 같은 길이 기간이 있으면 그것, 없으면(전체 기간처럼 앞선 자료가 없을 때) 선택 기간의 앞 절반과 뒤 절반 */
function changeBasis(r, p) {
  if (p) return { cur: r, prev: p, half: false };
  const n = r.months?.length || 0;
  if (n < 4) return null;
  const k = Math.floor(n / 2);
  const mk = (ms) => ({ months: ms, set: new Set(ms), from: ms[0], to: ms.at(-1), span: ms.length });
  return { cur: mk(r.months.slice(n - k)), prev: mk(r.months.slice(0, n - k)), half: true };
}
/** 집계 단위별 묶음 */
function bucketsOf(months, unit) {
  const out = [];
  for (const m of months) {
    const y = m.slice(0, 4), q = Math.ceil(+m.slice(5, 7) / 3);
    const key = unit === 'y' ? y : unit === 'q' ? `${y}-Q${q}` : m;
    const label = unit === 'y' ? `${y}년` : unit === 'q' ? `${y.slice(2)}.${q}Q` : ym(m);
    if (!out.length || out.at(-1).key !== key) out.push({ key, label, months: [] });
    out.at(-1).months.push(m);
  }
  return out;
}
/** 스냅샷처럼 '시점' 데이터: 기간 시작 직전 시점(base)과 기간 안 시점들 */
function pointWindow(list, r, monthOf = (x) => x.month) {
  const inR = list.filter((x) => monthOf(x) >= r.from && monthOf(x) <= r.to);
  const before = list.filter((x) => monthOf(x) < r.from).at(-1);
  const base = before || inR[0] || null;
  const end = inR.at(-1) || null;
  const pts = before ? [before, ...inR] : inR;
  return { base, end, pts, baseInside: !before };
}
/** 시점 데이터를 단위별로: 각 묶음의 마지막 시점 */
function pointsByUnit(pts, unit, monthOf = (x) => x.month) {
  const B = bucketsOf(pts.map(monthOf), unit);
  return B.map((b) => ({ label: b.label, item: [...pts].reverse().find((x) => b.months.includes(monthOf(x))) }));
}

// ───────── 기간 선택 막대 (모든 화면 공통) ─────────
function periodBar(r, { units = true, note = '', what = '' } = {}) {
  const P = S.profile.periods || {};
  const chips = PERIODS.map(([k, l]) => `<button data-pp="${k}" class="${r.p === k ? 'on' : ''}">${l}</button>`).join('');
  const info = r.empty ? '<span class="muted">데이터가 없습니다</span>'
    : `<b>${ymFull(r.from)} ~ ${ymFull(r.to)}</b> · ${r.span}개월${r.months.length < r.span ? ` <span class="muted">(데이터 있는 달 ${r.months.length}개)</span>` : ''}${r.clipped ? ` · <span class="warn">보유 데이터 ${ymFull(r.dataFrom)}~${ymFull(r.dataTo)}</span>` : ''}`;
  return `<div class="pbar" data-pkey="${r.key}">
    <div class="pbar-row"><span class="pbar-k">분석 기간${what ? ` <span class="muted">· ${what}</span>` : ''}</span>
      <div class="seg pchips">${chips}</div>
      ${r.p === 'custom' && !r.empty ? `<span class="pcustom"><input type="month" data-pf value="${r.from}" min="${r.dataFrom}" max="${r.dataTo}" aria-label="시작 월"> ~ <input type="month" data-pt value="${r.to}" min="${r.dataFrom}" max="${r.dataTo}" aria-label="끝 월"></span>` : ''}
      ${units ? `<select data-pu aria-label="집계 단위">${UNITS.map(([k, l]) => `<option value="${k}" ${r.unitSel === k ? 'selected' : ''}>${k === 'auto' ? `자동(${UNITS.find((u) => u[0] === r.unit)[1]})` : l}</option>`).join('')}</select>` : ''}
    </div>
    <div class="pbar-info small">${info}${r.curExcluded ? ` · 진행 중인 ${monthLabel(curMonth())}은 제외 <button class="link" data-pcur="1">포함</button>` : ''}${r.curIncluded ? ` · <span class="warn">진행 중인 ${monthLabel(curMonth())} 포함</span> <button class="link" data-pcur="0">제외</button>` : ''}${note ? ` · ${note}` : ''}
      <label class="check inline plink"><input type="checkbox" data-plink ${P.link ? 'checked' : ''}> 모든 화면 같은 기간</label></div>
  </div>`;
}
// 기간 막대·범례 토글: 화면을 다시 그려도 한 번만 연결
document.addEventListener('click', async (e) => {
  const lg = e.target.closest('[data-ser]');
  if (lg) {
    const w = lg.closest('.combo');
    const off = lg.classList.toggle('off');
    w.querySelectorAll(`.s${lg.dataset.ser}`).forEach((n) => { n.style.display = off ? 'none' : ''; });
    return;
  }
  const bar = e.target.closest('.pbar');
  if (!bar) return;
  const key = bar.dataset.pkey;
  const b = e.target.closest('[data-pp]');
  if (b) { await setPeriod(key, { p: b.dataset.pp }); renderApp(); return; }
  const c = e.target.closest('[data-pcur]');
  if (c) { await setPeriod(key, { inclCur: c.dataset.pcur === '1' }); renderApp(); }
});
document.addEventListener('change', async (e) => {
  const bar = e.target.closest?.('.pbar');
  if (!bar) return;
  const key = bar.dataset.pkey;
  if (e.target.matches('[data-pu]')) await setPeriod(key, { unit: e.target.value });
  else if (e.target.matches('[data-pf]')) await setPeriod(key, { from: e.target.value });
  else if (e.target.matches('[data-pt]')) await setPeriod(key, { to: e.target.value });
  else if (e.target.matches('[data-plink]')) {
    const P = (S.profile.periods ||= {});
    if (e.target.checked) { P._all = { ...(P[key] || { p: 'all' }) }; P.link = true; } else { P[key] = { ...(P._all || { p: 'all' }) }; P.link = false; }
    await DB.set(kP(), S.profile);
  } else return;
  renderApp();
});

// ───────── 표시 규칙 ─────────
/** 부호를 항상 붙이는 금액(만원 단위) */
const sMan = (v) => (v == null ? '미확보' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${man(Math.abs(v))}`);
const sPct = (v, d = 1) => (v == null || !isFinite(v) ? '-' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`);
const tone = (v, goodUp = true) => (v == null || Math.abs(v) < 1e-9 ? '' : (v > 0) === goodUp ? 'pos' : 'neg');
/** 직전 같은 길이 기간과 비교 문구 */
function cmpLine(cur, prev, { goodUp = true, isPct = false, label = '직전 같은 기간' } = {}) {
  if (prev == null || cur == null) return '';
  const d = cur - prev;
  if (Math.abs(d) < (isPct ? 0.05 : 0.5)) return `<span class="delta">${label}과 같음</span>`;
  const good = goodUp ? d > 0 : d < 0;
  return `<span class="delta ${good ? 'good' : 'bad'}">${label} 대비 ${d > 0 ? '▲' : '▼'} ${isPct ? `${Math.abs(d).toFixed(1)}%p` : man(Math.abs(d))}</span>`;
}

// ───────── 혼합 차트: 선(왼쪽 축) + 막대(오른쪽 축 또는 같은 축), 음수·빈 값(미확보) 지원, 범례로 켜고 끄기 ─────────
function comboChart({ labels, lines = [], bars = [], height = 240, money = true, barAxis = 'right', fmt, barFmt, compact = false }) {
  const narrow = window.innerWidth < 860 || compact;
  const twoAxes = bars.length && lines.length && barAxis === 'right';
  const W = narrow ? 420 : 780, H = narrow ? Math.round(height * 0.9) : height, L = narrow ? 52 : 64, R = twoAxes ? (narrow ? 48 : 60) : 14, T = 14, B = 30;
  const f = fmt || ((v) => (money ? man(v) : String(Math.round(v * 10) / 10)));
  const bf = barFmt || f;
  const scale = (vals) => {
    const all = vals.filter((v) => v != null && isFinite(v));
    let lo = Math.min(0, ...all), hi = Math.max(0, ...all);
    if (hi === lo) hi = lo + 1;
    const step = niceStep(hi - lo);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    return { lo, hi, step, y: (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1)) };
  };
  const lineVals = lines.flatMap((s) => s.values), barVals = bars.flatMap((s) => s.values);
  const sl = scale(twoAxes ? lineVals : [...lineVals, ...barVals]);
  const sb = twoAxes ? scale(barVals) : sl;
  const n = Math.max(1, labels.length), gw = (W - L - R) / n;
  const cx = (i) => L + gw * i + gw / 2;
  let g = '';
  for (let v = sl.lo; v <= sl.hi + 1e-9; v += sl.step) g += `<line x1="${L}" x2="${W - R}" y1="${sl.y(v)}" y2="${sl.y(v)}" class="grid"/><text x="${L - 6}" y="${sl.y(v) + 4}" class="tick" text-anchor="end">${f(v)}</text>`;
  if (twoAxes) for (let v = sb.lo; v <= sb.hi + 1e-9; v += sb.step) g += `<text x="${W - R + 6}" y="${sb.y(v) + 4}" class="tick axr" text-anchor="start">${bf(v)}</text>`;
  if (sl.lo < 0) g += `<line x1="${L}" x2="${W - R}" y1="${sl.y(0)}" y2="${sl.y(0)}" stroke="var(--line)" stroke-width="1.4"/>`;
  const bw = Math.min(26, (gw * 0.7) / Math.max(1, bars.length));
  bars.forEach((s, j) => {
    s.values.forEach((v, i) => {
      if (v == null) return;
      const x = cx(i) - (bw * bars.length) / 2 + j * bw;
      const col = s.signColor && v < 0 ? s.signColor : s.color;
      g += `<rect class="s${j}" x="${x + 1}" y="${Math.min(sb.y(v), sb.y(0))}" width="${Math.max(1, bw - 2)}" height="${Math.max(1, Math.abs(sb.y(v) - sb.y(0)))}" rx="2" fill="${col}" opacity="${twoAxes ? 0.55 : 0.9}"><title>${esc(labels[i])} ${esc(s.name)} ${bf(v)}${money ? '원' : ''}</title></rect>`;
    });
  });
  lines.forEach((s, k) => {
    const j = bars.length + k;
    const pts = s.values.map((v, i) => (v == null ? null : [cx(i), sl.y(v)]));
    // span: 드문드문 있는 시점(스냅샷)은 빈칸을 건너 이어 그린다
    const d = s.span ? pts.filter(Boolean).map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')
      : pts.reduce((acc, p, i) => (p ? acc + `${acc && pts[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}` : acc), '');
    if (s.area && pts.filter(Boolean).length > 1 && (s.span || pts.every((p) => p) )) { const fp = pts.filter(Boolean); g += `<path class="s${j}" d="${d}L${fp.at(-1)[0]},${sl.y(Math.max(sl.lo, 0))}L${fp[0][0]},${sl.y(Math.max(sl.lo, 0))}Z" fill="${s.color}" opacity=".10"/>`; }
    g += `<path class="s${j}" d="${d}" fill="none" stroke="${s.color}" stroke-width="2.2" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
    pts.forEach((p, i) => { if (p && (s.big || labels.length <= 40 || i === pts.length - 1)) g += `<circle class="s${j}" cx="${p[0]}" cy="${p[1]}" r="${s.big ? 5.5 : labels.length > 24 ? 2.2 : 3.2}" fill="${s.color}"${s.big ? ' stroke="var(--panel)" stroke-width="1.5"' : ''}><title>${esc(labels[i])} ${esc(s.name)} ${f(s.values[i])}${money ? '원' : ''}</title></circle>`; });
  });
  const every = Math.ceil(n / (narrow ? 6 : 12));
  labels.forEach((lab, i) => { if (i % every === 0 || i === n - 1) g += `<text x="${cx(i)}" y="${H - 10}" class="tick" text-anchor="middle">${esc(lab)}</text>`; });
  const all = [...bars.map((s) => ({ ...s, kind: 'bar' })), ...lines.map((s) => ({ ...s, kind: 'line' }))];
  const legend = `<div class="legend combo-legend">${all.map((s, j) => `<button type="button" data-ser="${j}" title="눌러서 숨기기/보이기"><i class="${s.kind === 'line' ? `ln${s.dash ? ' dash' : ''}` : ''}" style="background:${s.color}"></i>${esc(s.name)}${twoAxes && s.kind === 'bar' ? ' <span class="muted">(오른쪽 축)</span>' : ''}</button>`).join('')}</div>`;
  return `<div class="combo">${legend}<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${g}</svg></div>`;
}

// ───────── 메뉴별 고정 요약 패널 ─────────
function paneCard(k, v, sub = '', cls = '') { return `<div class="pn ${cls}"><span class="pn-k">${k}</span><span class="pn-s ${cls.includes('hero') ? 'pn-v' : ''}">${v}</span>${sub ? `<span class="pn-d">${sub}</span>` : ''}</div>`; }
function paneRows(title, rows, cls = '') { return `<div class="pn pn-list ${cls}"><span class="pn-k">${title}</span>${rows.map(([a, b, c = '']) => `<span class="pn-row"><span>${a}</span><b class="${c}">${b}</b></span>`).join('')}</div>`; }
function summaryPane() {
  const st = S.store, v = S.view;
  const eOn = estateOn();
  const list = st.snapshots.length ? snapSummaries().map((x) => ({ ...x, sum: lensSum(x.sum, eOn) })) : [];
  const last = list.at(-1), sum = last?.sum, snap = last?.snap;
  const asOf = sum ? `${ymFull(sum.month)} 스냅샷 기준` : '';
  const months = [...new Set(st.transactions.map((t) => t.month))].sort();
  const out = [];
  const head = (t) => out.push(`<div class="pane-title">${t}</div>`);
  if (v === 'home') {
    head(`현재 상태 · ${asOf || '자산 데이터 없음'}`);
    if (sum) {
      const prev = list.at(-2)?.sum;
      out.push(paneCard(`순자산 (${eOn.own && eOn.lease ? '모두 포함' : [eOn.own ? '' : '보유 부동산 제외', eOn.lease ? '' : '거주 부동산 제외'].filter(Boolean).join(' · ')})`, `${man(sum.net)}원`, [prev ? `직전 스냅샷 대비 ${sMan(sum.net - prev.net)}` : ''].filter(Boolean).join(' · '), 'pn-hero'));
      out.push(paneRows('자산·부채', [['총자산', man(sum.assets)], ['총부채', man(sum.debt), 'neg'], ['유동자산', man(sum.liquid)]]));
      out.push(paneRows('자산군', BS_GROUPS.filter((g) => sum.groups[g]).map((g) => [`<i class="sw" style="background:${GROUP_COLOR[g]}"></i>${g}`, `${man(sum.groups[g])} <span class="muted">${pct((sum.groups[g] / (sum.assets || 1)) * 100)}</span>`]), 'pn-groups'));
    } else out.push(paneCard('자산', '뱅샐 파일을 넣으면 표시'));
  } else if (v === 'cash') {
    const r = periodRange('cash', months, { complete: true });
    const flow = monthlyCashflow(st.transactions, st.flags).filter((x) => r.set.has(x.month));
    const n = flow.length || 1;
    const T = flow.reduce((a, x) => ({ i: a.i + x.income, e: a.e + x.expense }), { i: 0, e: 0 });
    head(`선택 기간 · ${r.empty ? '-' : `${ym(r.from)}~${ym(r.to)} (${flow.length}개월)`}`);
    out.push(paneCard('저축 (수입−지출)', `${sMan(T.i - T.e)}원`, `저축률 ${pct(T.i ? ((T.i - T.e) / T.i) * 100 : 0)}`, 'pn-hero'));
    out.push(paneRows('합계', [['수입', man(T.i)], ['지출', man(T.e)]]));
    out.push(paneRows('월평균', [['수입', man(T.i / n)], ['지출', man(T.e / n)], ['저축', sMan((T.i - T.e) / n), tone(T.i - T.e)]]));
    if (sum) out.push(paneRows(`현재 잔액 · ${ym(sum.month)}`, [['현금·저축', man(sum.groups.현금성 + sum.groups.저축)]]));
  } else if (v === 'invest') {
    const M = typeof investMonthly === 'function' ? investMonthly() : null;
    if (M?.accts.length) {
      const R = imCombine(M.accts), e = R.at(-1);
      head(`월말 평가 · ${ym(e.ym)}${e.ym === curMonth() ? ' 진행 중' : ''}`);
      out.push(paneCard('지금 가치', `${man(e.total)}원`, e.cash != null ? `주식 ${man(e.val)} · 예수금 ${man(e.cash)}` : '주식 평가 · 예수금 자료 없음', 'pn-hero'));
      out.push(paneRows('계좌 전체 기준', [[e.dep != null ? '넣은 돈' : '매입원금', man(e.dep ?? e.cost)], [e.dep != null ? '계좌 수익률' : '보유 종목 수익률', sPct(e.dep != null ? (e.total / e.dep - 1) * 100 : (e.val / e.cost - 1) * 100), tone(e.dep != null ? e.total - e.dep : e.val - e.cost)], ['누적 실현손익', sMan(e.cumReal), tone(e.cumReal)]]));
    }
    head(`현재 상태 · ${asOf || '-'}`);
    if (sum) {
      const cash = sum.items.filter((i) => i.kind === '예수금' && !i.excluded).reduce((s, i) => s + i.value, 0);
      out.push(paneCard('총투자자산', `${man(sum.invest.value + cash)}원`, `주식 ${man(sum.invest.value)} · 예수금 ${man(cash)}`, 'pn-hero'));
      out.push(paneRows('뱅샐 기준', [['매입원금', man(sum.invest.principal)], ['미실현손익', `${sMan(sum.invest.gain)} (${sPct(sum.invest.pct)})`, tone(sum.invest.gain)]]));
    }
    if (st.broker.rows.length) {
      const A = brokerAnalysis();
      const r = periodRange('invest', Object.keys(A.months));
      const T = r.months.reduce((a, m) => ({ re: a.re + A.months[m].realized, c: a.c + A.months[m].fee + A.months[m].tax, net: a.net + A.months[m].inExt - A.months[m].outExt }), { re: 0, c: 0, net: 0 });
      out.push(paneRows(`증권사 PDF · ${ym(r.from)}~${ym(r.to)}`, [['실현손익', sMan(T.re), tone(T.re)], ['거래 비용', man(T.c)], ['외부 순입금', sMan(T.net)]]));
    }
  } else if (v === 'estate') {
    const props = estateProps();
    const own = props.filter((p) => !['매도 완료', '임차 보증금', '거주 종료'].includes(p.role));
    const val = own.reduce((s, p) => s + (p.value || 0), 0);
    const dep = own.reduce((s, p) => s + (p.tenantDeposit || 0), 0);
    const gain = own.reduce((s, p) => s + (p.value && p.buyPrice ? p.value - p.buyPrice : 0), 0);
    head(`현재 상태 · ${asOf || '입력값 기준'}`);
    out.push(paneCard('부동산 순자산', `${man(val - dep)}원`, '시세 − 받은 보증금 (공동명의는 전체 금액)', 'pn-hero'));
    out.push(paneRows('구성', [['보유 시세', man(val)], ['받은 보증금(부채)', man(dep), 'neg'], ['평가차익', sMan(gain), tone(gain)]]));
    const lease = props.filter((p) => p.role === '임차 보증금');
    if (lease.length) out.push(paneRows('거주 임차', lease.map((p) => [esc(p.name.slice(0, 12)), man(p.value || p.leaseDeposit || 0)])));
  } else if (v === 'finance') {
    head(`현재 상태 · ${asOf || '-'}`);
    if (sum) {
      const loans = snap.loans || [];
      const bal = loans.reduce((s, l) => s + l.balance, 0);
      const mi = monthlyInterest(loans);
      out.push(paneCard('대출 잔액', `${man(bal)}원`, `${loans.length}건 · 월 이자 약 ${man(mi)}`, 'pn-hero'));
      out.push(paneRows('금융자산', [['현금성', man(sum.groups.현금성)], ['예적금', man(sum.groups.저축)], ['연금', man(sum.groups.연금)]]));
      const next = loans.filter((l) => l.maturity && dday(l.maturity) >= 0).sort((a, b) => a.maturity.localeCompare(b.maturity))[0];
      if (next) out.push(paneCard('다음 만기', esc(next.name.slice(0, 16)), `${next.maturity} · D-${dday(next.maturity)}`));
    }
  } else if (v === 'etc') {
    head(`현재 상태 · ${asOf || '-'}`);
    if (sum) {
      const items = sum.items.filter((i) => i.side === 'asset' && ['차량·동산', '보험', '기타'].includes(i.group) && !i.excluded);
      const info = st.etcInfo || {};
      const buy = items.reduce((s, i) => s + (info[i.name]?.buyPrice || 0), 0);
      const val = items.reduce((s, i) => s + i.value, 0);
      const valBought = items.filter((i) => info[i.name]?.buyPrice).reduce((s, i) => s + i.value, 0);
      out.push(paneCard('기타 자산 평가액', `${man(val)}원`, `${items.length}개 항목`, 'pn-hero'));
      out.push(paneRows('취득 대비', [['취득금액(입력분)', buy ? man(buy) : '미입력'], ['감가(입력분)', buy ? sMan(valBought - buy) : '-', buy ? tone(valBought - buy) : '']]));
    }
  } else if (v === 'check') {
    const issues = findIssues();
    const lv = { high: '긴급', warn: '주의', info: '참고' };
    head('현재 상태 · 점검 결과');
    out.push(`<div class="pn pn-issues"><span class="pn-k">주요 경고 ${issues.length}건</span>${issues.slice(0, 4).map((i) => `<span class="pn-iss ${i.level}"><em>${lv[i.level]}</em>${esc(i.title.length > 30 ? i.title.slice(0, 30) + '…' : i.title)}</span>`).join('') || '<span class="muted small">없음</span>'}</div>`);
    if (sum) {
      const fs = flowStats();
      const cover = fs.expense ? sum.liquid / fs.expense : null;
      out.push(paneCard('비상자금', cover != null ? `${cover.toFixed(1)}개월분` : '-', `유동자산 ${man(sum.liquid)} / 월평균 지출 ${man(fs.expense)}`, cover != null && cover < 3 ? 'warn' : ''));
      const dues = (snap.loans || []).filter((l) => l.maturity && dday(l.maturity) >= 0).sort((a, b) => a.maturity.localeCompare(b.maturity)).slice(0, 3);
      if (dues.length) out.push(paneRows('만기 일정', dues.map((l) => [esc(l.name.slice(0, 12)), `D-${dday(l.maturity)}`, dday(l.maturity) <= 180 ? 'neg' : ''])));
    }
  } else if (v === 'data') {
    head('자료별 반영 상태');
    const pr = S.profile;
    const lastTx = months.at(-1);
    out.push(paneRows('가계부 (편한가계부)', [['마지막 월', lastTx ? ymFull(lastTx) : '<span class="warn">미확보</span>'], ['거래', `${nf.format(st.transactions.length)}건`]]));
    out.push(paneRows('자산 (뱅샐)', [['마지막 스냅샷', sum ? ymFull(sum.month) : '<span class="warn">미확보</span>'], ['추출', snap ? fmtDateTime(snap.exportedAt).slice(0, 10) : '-'], ['스냅샷', `${st.snapshots.length}개`]]));
    const bf = st.broker.files;
    out.push(paneRows('증권사 PDF', bf.length ? Object.entries(bf.reduce((m, f) => ((m[f.acctKey] = !m[f.acctKey] || m[f.acctKey] < f.to ? f.to : m[f.acctKey]), m), {})).map(([k, to]) => [esc(brAcctName(k)), `~${to}`]) : [['반영된 파일', '<span class="warn">없음</span>']]));
    const stale = sum ? Math.round((Date.now() - Date.parse(snap.exportedAt || `${sum.month}-28`)) / 864e5) : null;
    if (stale != null && stale > 40) out.push(paneCard('갱신 필요', `뱅샐 ${stale}일 지남`, '월초에 새 파일을 넣어 주세요', 'warn'));
    if (pr.lastSync) out.push(paneCard('마지막 동기화', fmtTime(pr.lastSync)));
  }
  return out.join('');
}
function bindPane() {
  const p = $('.pane');
  if (!p) return;
  const t = p.querySelector('.pane-toggle');
  if (t) t.onclick = async () => { S.profile.paneOpen = !p.classList.contains('open'); p.classList.toggle('open', S.profile.paneOpen); await DB.set(kP(), S.profile); };
}
