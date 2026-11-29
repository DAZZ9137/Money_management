// 셀프자산관리 — 자산·투자·전망 화면 (뱅크샐러드 스냅샷 + 편한가계부 흐름)

const GROUP_COLOR = { 현금성: '#3b63c4', 저축: '#6f95e3', 투자: '#2f7d5b', 연금: '#79b07a', 보험: '#b7791f', 부동산: '#8a6fb0', '차량·동산': '#8a8780', 기타: '#c0bdb5' };
const PALETTE = ['#3b63c4', '#2f7d5b', '#c8553d', '#b7791f', '#8a6fb0', '#2b9aa8', '#d47fa6', '#8a8780', '#6f95e3', '#79b07a'];
const signPct = (v, d = 1) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`);
const signMan = (v) => `${v > 0 ? '+' : ''}${man(v)}`;
const dday = (iso) => Math.ceil((Date.parse(iso) - Date.parse(today())) / 864e5);

// ───────── 차트 ─────────
function lineChart({ labels, series, height = 220, money = true, compact = false }) {
  const narrow = window.innerWidth < 860 || compact;
  const W = narrow ? 400 : 760, H = narrow ? Math.round(height * 0.85) : height, L = narrow ? 50 : 64, R = narrow ? 24 : 34, T = 14, B = 30;
  const all = series.flatMap((s) => s.values.filter((v) => v != null));
  let lo = Math.min(0, ...all), hi = Math.max(1, ...all);
  if (lo < 0 && hi <= 0) hi = 0;
  const step = niceStep(hi - lo);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
  const x = (i) => (labels.length === 1 ? (L + W - R) / 2 : L + ((W - L - R) * i) / (labels.length - 1));
  let g = '';
  for (let v = lo; v <= hi + 1e-6; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" class="tick" text-anchor="end">${money ? man(v) : v}</text>`;
  const every = Math.ceil(labels.length / (narrow ? 6 : 12));
  labels.forEach((lab, i) => { if (i % every === 0 || i === labels.length - 1) g += `<text x="${x(i)}" y="${H - 10}" class="tick" text-anchor="middle">${esc(lab)}</text>`; });
  for (const s of series) {
    const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)]));
    const path = pts.reduce((acc, p, i) => (p ? acc + `${acc && pts[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}` : acc), '');
    if (s.area && pts.filter(Boolean).length > 1) {
      const f = pts.filter(Boolean);
      g += `<path d="${path}L${f.at(-1)[0]},${y(Math.max(lo, 0))}L${f[0][0]},${y(Math.max(lo, 0))}Z" fill="${s.color}" opacity=".10"/>`;
    }
    g += `<path d="${path}" fill="none" stroke="${s.color}" stroke-width="2.2" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
    pts.forEach((p, i) => { if (p) g += `<circle cx="${p[0]}" cy="${p[1]}" r="3.2" fill="${s.color}"><title>${esc(labels[i])} ${esc(s.name)} ${won(s.values[i])}</title></circle>`; });
  }
  const legend = series.length > 1 ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return `${legend}<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${g}</svg>`;
}
function donut(items, { center = '', sub = '' } = {}) {
  const total = items.reduce((s, i) => s + Math.max(0, i.value), 0) || 1;
  const R = 70, C = 2 * Math.PI * R;
  let acc = 0, arcs = '';
  for (const it of items) {
    const v = Math.max(0, it.value);
    if (!v) continue;
    const len = (v / total) * C;
    arcs += `<circle r="${R}" cx="90" cy="90" fill="none" stroke="${it.color}" stroke-width="26" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-acc}" transform="rotate(-90 90 90)"><title>${esc(it.name)} ${won(v)} (${pct((v / total) * 100)})</title></circle>`;
    acc += len;
  }
  const legend = items.filter((i) => i.value > 0).map((i) => `<li><i style="background:${i.color}"></i><span class="dl-name">${esc(i.name)}</span><span class="dl-val">${man(i.value)}</span><span class="dl-pct">${pct((i.value / total) * 100)}</span></li>`).join('');
  return `<div class="donut"><svg viewBox="0 0 180 180" class="donut-svg">${arcs}<text x="90" y="86" text-anchor="middle" class="d-center">${esc(center)}</text><text x="90" y="106" text-anchor="middle" class="d-sub">${esc(sub)}</text></svg><ul class="dlegend">${legend}</ul></div>`;
}
function stackBars(labels, rows, groups) {
  // rows[i] = { 그룹: 값 }, 막대 하나 = 한 달
  const max = Math.max(1, ...rows.map((r) => groups.reduce((s, g) => s + Math.max(0, r[g] || 0), 0)));
  return `<div class="stack">${labels.map((lab, i) => `<div class="st-row"><span class="st-lab">${esc(lab)}</span><span class="st-track">${groups.map((g) => { const v = Math.max(0, rows[i][g] || 0); return v ? `<span style="width:${(v / max) * 100}%;background:${GROUP_COLOR[g] || '#999'}" title="${esc(g)} ${won(v)}"></span>` : ''; }).join('')}</span><span class="st-val">${man(groups.reduce((s, g) => s + Math.max(0, rows[i][g] || 0), 0))}</span></div>`).join('')}</div>
  <div class="legend">${groups.map((g) => `<span><i style="background:${GROUP_COLOR[g]}"></i>${esc(g)}</span>`).join('')}</div>`;
}

// ───────── 공통 계산 ─────────
function snapSummaries() {
  const st = S.store;
  // 부동산 탭에서 입력한 '받은 보증금'(세입자에게 돌려줄 돈)은 뱅샐에 없으므로 부채로 더한다
  const deposits = (st.estate?.props || []).filter((p) => p.tenantDeposit && p.role !== '매도 완료' && p.role !== '임차 보증금')
    .filter((p) => !['거주 종료'].includes(p.role))
    .map((p) => ({ side: 'debt', name: `${p.name} 받은 보증금`, amount: p.tenantDeposit, share: 100, from: null, estate: true }));
  const cfg = { ...st.bsConfig, manual: [...(st.bsConfig.manual || []), ...deposits] };
  return [...st.snapshots].sort((a, b) => a.month.localeCompare(b.month)).map((s) => ({ snap: s, sum: snapshotSummary(s, cfg) }));
}
/** 최근 완결된 달(진행 중인 이번 달 제외) 기준 평균 */
function flowStats(n = 6) {
  const flow = monthlyCashflow(S.store.transactions, S.store.flags);
  const thisMonth = today().slice(0, 7);
  const done = flow.filter((r) => r.month < thisMonth);
  const last = (done.length ? done : flow).slice(-n);
  const avg = (k) => (last.length ? last.reduce((s, r) => s + r[k], 0) / last.length : 0);
  return { months: last.length, expense: avg('expense'), income: avg('income'), saving: avg('saving'), rate: avg('savingRate'), flow, last };
}
function monthlyInterest(loans) { return loans.reduce((s, l) => s + (l.balance * (l.rate || 0)) / 100 / 12, 0); }

function noSnapshot(main, title, extra = '') {
  main.innerHTML = `<header class="page-head"><h1>${title}</h1></header>
  <section class="card"><h2>뱅크샐러드 데이터가 아직 없습니다</h2>
  <p class="muted">뱅크샐러드 앱 <b>설정 → 데이터 내보내기 → 파일로 받기</b>로 받은 ZIP을 <b>설정 → 데이터 넣기</b>에 올리면 계좌 잔액, 증권 종목, 대출이 자동으로 정리됩니다. 매달 같은 시점(월말이나 다음 달 초)에 한 번씩 올리면 순자산 추이가 쌓입니다.</p>
  <div class="row"><button class="primary" id="go-data">데이터 넣기로 가기</button>${S.store.valuations.length ? '<button id="go-sheet">자산현황 시트 기록 보기</button>' : ''}</div></section>${extra}`;
  $('#go-data').onclick = () => { S.view = 'data'; renderApp(); };
  if ($('#go-sheet')) $('#go-sheet').onclick = () => { S.ui.assetMode = 'sheet'; renderApp(); };
}
function snapSelect(id, list) {
  if (!S.ui.snapMonth || !list.some((x) => x.sum.month === S.ui.snapMonth)) S.ui.snapMonth = list.at(-1).sum.month;
  return `<select id="${id}">${[...list].reverse().map((x) => `<option value="${x.sum.month}" ${x.sum.month === S.ui.snapMonth ? 'selected' : ''}>${monthLabel(x.sum.month)} 기준</option>`).join('')}</select>`;
}
function modeTabs() {
  if (!S.store.valuations.length) return '';
  const m = S.ui.assetMode || 'snap';
  return `<div class="seg"><button data-mode="snap" class="${m === 'snap' ? 'on' : ''}">뱅샐 스냅샷</button><button data-mode="sheet" class="${m === 'sheet' ? 'on' : ''}">자산현황 시트</button></div>`;
}
function bindModeTabs() {
  const seg = $('.seg');
  if (seg) seg.onclick = (e) => { const b = e.target.closest('[data-mode]'); if (b) { S.ui.assetMode = b.dataset.mode; renderApp(); } };
}

// ───────── 자산 ─────────
function viewAsset(main, months, opts = {}) {
  const home = !!opts.home;
  if (!home && S.ui.assetMode === 'sheet' && S.store.valuations.length) { viewAssetSheet(main, months); $('#main .page-head').insertAdjacentHTML('beforeend', modeTabs()); bindModeTabs(); return; }
  const list = snapSummaries().map((x) => ({ ...x, sum: applyScope(x.sum) }));
  if (!list.length) return home ? viewHomeNoSnap(main, months) : noSnapshot(main, '자산');
  const sel = snapSelect('snap-m', list);
  const shownGroups = BS_GROUPS.filter((g) => assetScope().groups.includes(g));
  const idx = list.findIndex((x) => x.sum.month === S.ui.snapMonth);
  const { snap, sum } = list[idx];
  const prev = list[idx - 1]?.sum;
  const fs = flowStats();
  const cover = fs.expense ? sum.liquid / fs.expense : null;
  const debtRatio = sum.assets ? (sum.debt / sum.assets) * 100 : 0;
  const finGroups = shownGroups.filter((g) => !['부동산', '차량·동산'].includes(g));
  const finTotal = finGroups.reduce((s, g) => s + sum.groups[g], 0);
  const loans = snap.loans || [];
  const mi = monthlyInterest(loans);

  // 직전 스냅샷 대비 변화와 그 사이 가계부 저축
  let change = '';
  if (prev) {
    const between = fs.flow.filter((r) => r.month > prev.month && r.month <= sum.month);
    const saved = between.reduce((s, r) => s + r.saving, 0);
    const dNet = sum.net - prev.net;
    const rows = [...shownGroups.map((g) => ({ name: g, d: sum.groups[g] - prev.groups[g] })), ...(assetScope().debt ? [{ name: '부채(감소가 +)', d: prev.debt - sum.debt }] : [])].filter((r) => Math.abs(r.d) >= 1);
    const max = Math.max(1, ...rows.map((r) => Math.abs(r.d)));
    change = `<section class="card">
      <h2>${sum.scoped ? '보기 범위' : '순자산'} 변화 분석 · ${monthLabel(prev.month)} → ${monthLabel(sum.month)}</h2>
      <div class="kpis three">
        <div class="kpi"><div class="k-label">순자산 증감</div><div class="k-val ${dNet < 0 ? 'neg' : 'pos'}">${signMan(dNet)}원</div></div>
        <div class="kpi"><div class="k-label">가계부 저축 (수입−지출, ${between.length}개월)</div><div class="k-val">${signMan(saved)}원</div></div>
        <div class="kpi"><div class="k-label">평가·기타 변동 (추정)</div><div class="k-val ${dNet - saved < 0 ? 'neg' : 'pos'}">${signMan(dNet - saved)}원</div><div class="delta">주가 변동, 부동산 시세 수정, 가계부 누락 등</div></div>
      </div>
      <div class="sbars">${rows.map((r) => `<div class="sbar"><span class="sb-name">${esc(r.name)}</span><span class="sb-track"><span class="sb-mid"></span><span class="sb-fill ${r.d < 0 ? 'neg' : 'pos'}" style="${r.d < 0 ? 'right:50%' : 'left:50%'};width:${(Math.abs(r.d) / max) * 50}%"></span></span><span class="sb-val ${r.d < 0 ? 'neg' : ''}">${signMan(r.d)}</span></div>`).join('')}</div>
    </section>`;
  }

  const trend = list.length > 1 ? `
    ${lineChart({ labels: list.map((x) => x.sum.month.slice(2).replace('-', '.')), series: [
      { name: sum.scoped ? `순자산(${scopeLabel()})` : '순자산', values: list.map((x) => x.sum.net), color: 'var(--brand)', area: true },
      { name: '금융자산(부동산·차량 제외)', values: list.map((x) => finGroups.reduce((s, g) => s + x.sum.groups[g], 0)), color: 'var(--c-accent)' },
      { name: '부채', values: list.map((x) => x.sum.debt), color: 'var(--c-expense)', dash: true }] })}
    <h3 class="mt">자산군 구성 변화</h3>${stackBars(list.map((x) => x.sum.month.slice(2).replace('-', '.')), list.map((x) => x.sum.groups), shownGroups)}`
    : `<p class="muted">스냅샷이 ${monthLabel(sum.month)} 하나라 추이는 다음 달 데이터부터 그려집니다. 매달 같은 시점에 뱅크샐러드 파일을 넣어 주세요.</p>${stackBars([sum.month.slice(2).replace('-', '.')], [sum.groups], shownGroups)}`;

  const loanRows = loans.map((l) => {
    const d = l.maturity ? dday(l.maturity) : null;
    return `<tr><td>${esc(l.name)}<div class="muted small">${esc(l.lender)} · ${esc(l.kind)}</div></td><td class="r nowrap">${won(l.balance)}</td><td class="r nowrap">${l.rate == null ? '-' : `${l.rate}%`}</td><td class="r nowrap">${won((l.balance * (l.rate || 0)) / 1200)}</td><td class="nowrap">${l.maturity || '-'}${d != null ? ` <span class="pill ${d <= 180 ? 'neg' : ''}">${d >= 0 ? `D-${d}` : '만기 지남'}</span>` : ''}</td><td class="r nowrap">${l.principal ? pct((1 - l.balance / l.principal) * 100) : '-'}</td></tr>`;
  }).join('');

  main.innerHTML = `
  <header class="page-head"><h1>${home ? '우리 자산 현황' : '자산'}</h1><div class="row">${home ? '' : modeTabs()}${sel}</div></header>
  ${scopeBar()}
  <p class="muted small">뱅크샐러드 내보내기 ${esc(fmtDateTime(snap.exportedAt))} 기준 · 지분·제외 보정 반영${snap.source ? ` · ${esc(snap.source)}` : ''}</p>
  <section class="kpis">
    <div class="kpi hero"><div class="k-label">${sum.scoped ? `순자산 · ${esc(scopeLabel())}` : '순자산'}</div><div class="k-val">${man(sum.net)}원</div>${prev ? `<span class="delta ${sum.net >= prev.net ? 'good' : 'bad'}">직전 스냅샷 대비 ${signMan(sum.net - prev.net)}</span>` : '<span class="delta">첫 스냅샷</span>'}${sum.scoped ? `<span class="delta">전체 순자산 ${man(sum.fullNet)}</span>` : ''}</div>
    <div class="kpi"><div class="k-label">${sum.scoped ? '범위 자산' : '총자산'}</div><div class="k-val">${man(sum.assets)}원</div><span class="delta">금융자산 ${man(finTotal)} · 실물 ${man(sum.groups.부동산 + sum.groups['차량·동산'])}</span></div>
    <div class="kpi"><div class="k-label">총부채</div><div class="k-val neg">${man(sum.debt)}원</div><span class="delta">자산 대비 ${pct(debtRatio)} · 월 이자 약 ${man(mi)}</span></div>
    <div class="kpi"><div class="k-label">유동자산 (현금성+저축)</div><div class="k-val ${cover != null && cover < 3 ? 'warn' : ''}">${man(sum.liquid)}원</div><span class="delta">${cover != null ? `월평균 지출의 ${cover.toFixed(1)}개월분` : '가계부를 넣으면 비상금 개월 수 계산'}</span></div>
  </section>
  ${home ? homeCards(snap, sum) : ''}
  <div class="grid2">
    <section class="card"><h2>자산 구성 <span class="muted small">${esc(scopeLabel())}</span></h2>${donut(shownGroups.map((g) => ({ name: g, value: sum.groups[g], color: GROUP_COLOR[g] })), { center: man(sum.assets), sub: sum.scoped ? '범위 자산' : '총자산' })}</section>
    <section class="card"><h2>금융자산 구성 <span class="muted small">부동산·차량 제외</span></h2>${donut(finGroups.map((g) => ({ name: g === '투자' ? '투자(주식·예수금)' : g, value: sum.groups[g], color: GROUP_COLOR[g] })), { center: man(finTotal), sub: '금융자산' })}</section>
  </div>
  <section class="card"><h2>순자산 추이</h2>${trend}</section>
  ${change}
  ${home ? homeBottom() : `<section class="card flush">
    <div class="pad"><h2>부채 · 대출 현황 <span class="muted small">월 이자는 잔액×금리÷12 추정</span></h2></div>
    <div class="scroll"><table class="tbl"><thead><tr><th>대출</th><th class="r">잔액</th><th class="r">금리</th><th class="r">월 이자(추정)</th><th>만기</th><th class="r">상환율</th></tr></thead>
    <tbody>${loanRows || '<tr><td colspan="6" class="muted">대출이 없습니다.</td></tr>'}${loans.length ? `<tr class="sel"><td><b>합계</b></td><td class="r nowrap"><b>${won(loans.reduce((s, l) => s + l.balance, 0))}</b></td><td></td><td class="r nowrap"><b>${won(mi)}</b></td><td colspan="2" class="muted small">연 ${man(mi * 12)}원</td></tr>` : ''}</tbody></table></div>
  </section>
  ${accountsCard(sum)}`}`;
  $('#snap-m').onchange = (e) => { S.ui.snapMonth = e.target.value; renderApp(); };
  bindModeTabs();
  bindScopeBar();
  bindAccountsCard();
  if (home) bindHome();
}
const fmtDateTime = (iso) => (iso ? iso.slice(0, 16).replace('T', ' ') : '-');

function accountsCard(sum) {
  const ro = Sync.viewOnly();
  const groups = [...BS_GROUPS, '부채'];
  const by = (g) => sum.items.filter((i) => (g === '부채' ? i.side === 'debt' : i.side === 'asset' && i.group === g));
  const st = S.store;
  const body = groups.map((g) => {
    const its = by(g);
    if (!its.length) return '';
    const stocks = its.filter((i) => i.kind === '종목');
    const rest = its.filter((i) => i.kind !== '종목');
    const hideZero = S.ui.showZero ? rest : rest.filter((i) => Math.round(i.amount) !== 0 || i.manual);
    const tot = its.reduce((s, i) => s + i.value, 0);
    const stockRow = stocks.length ? `<tr><td>보유 종목 ${stocks.length}개 <button class="link" data-goinv="1">투자 화면에서 보기 →</button></td><td class="r nowrap">${won(stocks.reduce((s, i) => s + i.amount, 0))}</td><td class="r">-</td><td class="r nowrap">${won(stocks.reduce((s, i) => s + i.value, 0))}</td><td></td></tr>` : '';
    const hidden = rest.length - hideZero.length;
    return `<tr class="grp"><td colspan="5"><b>${esc(g)}</b> <span class="muted">${its.length}개 · ${won(tot)}${hidden ? ` · 0원 ${hidden}개 숨김` : ''}</span></td></tr>` + stockRow + hideZero.map((i) => `
      <tr class="${i.excluded ? 'off' : ''}"><td>${esc(i.name)}${i.kind === '예수금' ? ' <span class="pill">예수금</span>' : ''}${i.manual ? ' <span class="pill on">직접 입력</span>' : ''}${i.excluded ? `<div class="small warn">${esc(i.excluded)}</div>` : ''}</td>
      <td class="r nowrap">${won(i.amount)}</td>
      <td class="r">${i.manual || ro || i.dup ? `${i.share}%` : `<input class="share" type="number" min="0" max="100" step="1" value="${i.share}" data-key="${esc(accountKey(i))}">%`}</td>
      <td class="r nowrap">${won(i.value)}</td>
      <td class="c">${i.manual ? (ro ? '' : `<button class="link danger" data-del="${esc(i.name)}">삭제</button>`) : i.dup || ro ? '' : `<label class="check inline"><input type="checkbox" class="excl" data-key="${esc(accountKey(i))}" ${st.bsConfig.accounts[accountKey(i)]?.exclude ? 'checked' : ''}> 제외</label>`}</td></tr>`).join('');
  }).join('');
  return `<section class="card flush" id="acc-card">
    <div class="pad row between"><h2>계좌별 상세 · 지분·제외 보정</h2><label class="check inline"><input type="checkbox" id="show-zero" ${S.ui.showZero ? 'checked' : ''}> 잔액 0원 항목도 보기</label></div>
    <p class="muted small pad0">공동명의 부동산은 지분(%)을, 내 자산이 아닌 항목(아이 계좌 등)은 제외를 지정하세요. 모든 달에 같은 기준이 적용됩니다. 뱅샐에 없는 자산·부채(세입자 전세보증금 등)는 아래에서 직접 추가합니다.</p>
    <div class="scroll"><table class="tbl acc"><thead><tr><th>항목</th><th class="r">뱅샐 금액</th><th class="r">지분</th><th class="r">반영 금액</th><th class="c">제외</th></tr></thead><tbody>${body}</tbody></table></div>
    ${ro ? '' : `<form id="manual-form" class="inline-form pad2">
      <label>구분<select name="side"><option value="debt">부채</option><option value="asset">자산</option></select></label>
      <label>자산군<select name="group">${BS_GROUPS.map((g) => `<option>${g}</option>`).join('')}</select></label>
      <label>이름<input name="name" required placeholder="예: 세입자 전세보증금"></label>
      <label>금액(원)<input name="amount" required inputmode="numeric" placeholder="예: 300000000"></label>
      <label>지분 %<input name="share" type="number" min="0" max="100" value="100"></label>
      <label>적용 시작 월<input name="from" type="month"></label>
      <button>직접 항목 추가</button>
    </form>`}
  </section>`;
}
function bindAccountsCard() {
  const card = $('#acc-card');
  if (!card) return;
  const st = S.store;
  $('#show-zero').onchange = (e) => { S.ui.showZero = e.target.checked; renderApp(); };
  card.onchange = async (e) => {
    const k = e.target.dataset.key;
    if (!k) return;
    const c = (st.bsConfig.accounts[k] ||= {});
    if (e.target.classList.contains('share')) c.share = Math.max(0, Math.min(100, Number(e.target.value) || 0));
    if (e.target.classList.contains('excl')) c.exclude = e.target.checked;
    if ((c.share ?? 100) === 100 && !c.exclude) delete st.bsConfig.accounts[k];
    await persist(); renderApp();
  };
  card.onclick = async (e) => {
    if (e.target.dataset?.goinv) { S.view = 'invest'; renderApp(); window.scrollTo(0, 0); return; }
    const n = e.target.dataset?.del;
    if (n == null) return;
    st.bsConfig.manual = st.bsConfig.manual.filter((m) => m.name !== n);
    await persist(); renderApp();
  };
  const f = $('#manual-form');
  if (f) f.onsubmit = async (e) => {
    e.preventDefault();
    const amount = Number(String(f.amount.value).replace(/[,\s원]/g, ''));
    if (!amount) return toast('금액을 숫자로 입력하세요.', 'error');
    st.bsConfig.manual.push({ side: f.side.value, group: f.group.value, name: f.name.value.trim(), amount, share: Number(f.share.value) || 100, from: f.from.value || null });
    await persist(); toast('직접 항목을 추가했습니다.', 'ok'); renderApp();
  };
}

// ───────── 투자 ─────────
function viewInvest(main, months) {
  if (S.ui.assetMode === 'sheet' && S.store.valuations.length) { viewInvestSheet(main, months); $('#main .page-head').insertAdjacentHTML('beforeend', modeTabs()); bindModeTabs(); return; }
  const list = snapSummaries();
  if (!list.length) { noSnapshot(main, '투자', investFlowHtml(months)); bindInvestFlow(months); return; }
  const sel = snapSelect('snap-i', list);
  const idx = list.findIndex((x) => x.sum.month === S.ui.snapMonth);
  const { snap, sum } = list[idx];
  const H = snap.holdings;
  const cash = sum.items.filter((i) => i.kind === '예수금' && !i.excluded).reduce((s, i) => s + i.value, 0);
  const brokers = holdingsBy(H, (h) => h.broker);
  const merged = holdingsBy(H, (h) => h.name);
  const top = merged.slice(0, 10);
  const totalV = sum.invest.value || 1;
  const top5 = merged.slice(0, 5).reduce((s, x) => s + x.value, 0) / totalV * 100;
  const buckets = [['-50% 이하', -1e9, -50], ['-50~-30%', -50, -30], ['-30~-10%', -30, -10], ['-10~0%', -10, 0], ['0~+10%', 0, 10], ['+10~+30%', 10, 30], ['+30% 이상', 30, 1e9]]
    .map(([name, a, b]) => { const hs = H.filter((h) => h.returnPct != null && h.returnPct >= a && h.returnPct < b); return { name, n: hs.length, v: hs.reduce((s, h) => s + h.value, 0), neg: b <= 0 }; });
  const bmax = Math.max(1, ...buckets.map((b) => b.n));
  const winners = H.filter((h) => h.value > h.principal).length;
  const sortKey = S.ui.hSort || 'value';
  const sorted = [...H].sort((a, b) => (sortKey === 'pct' ? (a.returnPct ?? 0) - (b.returnPct ?? 0) : sortKey === 'gain' ? (a.value - a.principal) - (b.value - b.principal) : sortKey === 'name' ? a.name.localeCompare(b.name) : b.value - a.value));
  const multi = merged.filter((m) => m.count > 1);
  const worst = [...H].filter((h) => h.returnPct != null && h.returnPct <= -50).sort((a, b) => a.returnPct - b.returnPct);
  const trend = list.length > 1 ? barChart({ labels: list.map((x) => x.sum.month.slice(2).replace('-', '.')), series: [{ name: '투자원금', values: list.map((x) => x.sum.invest.principal), color: 'var(--c-trf)' }, { name: '평가금액', values: list.map((x) => x.sum.invest.value), color: 'var(--c-income)' }], height: 200 }) : '';

  main.innerHTML = `
  <header class="page-head"><h1>투자</h1><div class="row">${modeTabs()}${sel}</div></header>
  <p class="muted small">뱅크샐러드 투자현황 ${esc(fmtDateTime(snap.exportedAt))} 기준 · 투자원금은 뱅크샐러드가 증권사에서 받은 값입니다(증권사별로 '매입금액' 기준이 다를 수 있음).</p>
  <section class="kpis">
    <div class="kpi hero"><div class="k-label">주식 평가금액</div><div class="k-val">${man(sum.invest.value)}원</div><span class="delta">예수금 ${man(cash)} 별도</span></div>
    <div class="kpi"><div class="k-label">투자원금</div><div class="k-val">${man(sum.invest.principal)}원</div><span class="delta">${brokers.length}개 증권사 · ${H.length}종목</span></div>
    <div class="kpi"><div class="k-label">평가손익</div><div class="k-val ${sum.invest.gain < 0 ? 'neg' : 'pos'}">${signMan(sum.invest.gain)}원</div><span class="delta">수익 ${winners}종목 · 손실 ${H.length - winners}종목</span></div>
    <div class="kpi"><div class="k-label">누적 수익률</div><div class="k-val ${sum.invest.pct < 0 ? 'neg' : 'pos'}">${signPct(sum.invest.pct, 2)}</div><span class="delta">상위 5종목 비중 ${pct(top5)}</span></div>
  </section>
  ${worst.length ? `<p class="note warn">원금 대비 -50% 이하 종목 ${worst.length}개 (평가 ${man(worst.reduce((s, h) => s + h.value, 0))}원, 손실 ${man(worst.reduce((s, h) => s + h.principal - h.value, 0))}원): ${esc(worst.slice(0, 6).map((h) => `${h.name} ${signPct(h.returnPct, 0)}`).join(', '))}${worst.length > 6 ? ' 외' : ''}. 정리·보유 판단을 점검해 보세요.</p>` : ''}
  <div class="grid2">
    <section class="card"><h2>증권사별 비중</h2>${donut(brokers.map((b, i) => ({ name: b.name, value: b.value, color: PALETTE[i % PALETTE.length] })), { center: man(sum.invest.value), sub: '평가금액' })}</section>
    <section class="card"><h2>증권사별 수익률</h2>${signedBars(brokers.map((b) => ({ name: `${b.name} (${b.count})`, value: b.pct })))}
      <table class="tbl num mt"><thead><tr><th>증권사</th><th>원금</th><th>평가</th><th>손익</th></tr></thead><tbody>${brokers.map((b) => `<tr><td>${esc(b.name)}</td><td>${man(b.principal)}</td><td>${man(b.value)}</td><td class="${b.gain < 0 ? 'neg' : ''}">${signMan(b.gain)}</td></tr>`).join('')}</tbody></table></section>
  </div>
  <div class="grid2">
    <section class="card"><h2>보유 비중 상위 10종목 <span class="muted small">여러 계좌 합산</span></h2>${hbars(top.map((t) => ({ name: t.name, amount: t.value })), { total: totalV })}</section>
    <section class="card"><h2>수익률 분포</h2>
      <div class="hist">${buckets.map((b) => `<div class="h-row"><span class="h-lab">${b.name}</span><span class="h-track"><span class="h-fill ${b.neg ? 'neg' : 'pos'}" style="width:${(b.n / bmax) * 100}%"></span></span><span class="h-n">${b.n}종목</span><span class="h-v">${man(b.v)}</span></div>`).join('')}</div>
      ${multi.length ? `<h3 class="mt">여러 계좌에 나눠 보유한 종목</h3><table class="tbl num"><thead><tr><th>종목</th><th>계좌 수</th><th>평가</th><th>수익률</th></tr></thead><tbody>${multi.map((m) => `<tr><td>${esc(m.name)}</td><td>${m.count}</td><td>${man(m.value)}</td><td class="${m.pct < 0 ? 'neg' : ''}">${signPct(m.pct)}</td></tr>`).join('')}</tbody></table>` : ''}
    </section>
  </div>
  ${trend ? `<section class="card"><h2>투자원금·평가금액 추이</h2>${trend}</section>` : ''}
  <section class="card flush">
    <div class="pad row between"><h2>보유 종목 전체 (${H.length})</h2><select id="h-sort">${[['value', '평가금액 큰 순'], ['pct', '수익률 낮은 순'], ['gain', '손익 작은 순'], ['name', '이름 순']].map(([k, l]) => `<option value="${k}" ${k === sortKey ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="scroll"><table class="tbl"><thead><tr><th>종목</th><th>증권사</th><th class="r">투자원금</th><th class="r">평가금액</th><th class="r">손익</th><th class="r">수익률</th><th class="r">비중</th></tr></thead>
    <tbody>${sorted.map((h) => `<tr><td>${esc(h.name)}</td><td class="nowrap muted">${esc(h.broker)}</td><td class="r nowrap">${won(h.principal)}</td><td class="r nowrap">${won(h.value)}</td><td class="r nowrap ${h.value < h.principal ? 'neg' : 'pos'}">${won(h.value - h.principal)}</td><td class="r nowrap ${h.returnPct < 0 ? 'neg' : 'pos'}">${signPct(h.returnPct)}</td><td class="r">${pct((h.value / totalV) * 100)}</td></tr>`).join('')}</tbody></table></div>
  </section>
  ${investFlowHtml(months)}`;
  $('#snap-i').onchange = (e) => { S.ui.snapMonth = e.target.value; renderApp(); };
  $('#h-sort').onchange = (e) => { S.ui.hSort = e.target.value; renderApp(); };
  bindModeTabs();
  bindInvestFlow(months);
}
function investFlowHtml(months) {
  if (!months.length) return '';
  const st = S.store, kw = st.settings.investKeywords;
  const flowMonth = S.ui.flowMonth && months.includes(S.ui.flowMonth) ? S.ui.flowMonth : months.at(-1);
  S.ui.flowMonth = flowMonth;
  const recent = months.slice(-12);
  const totals = recent.map((m) => investmentTransfers(st.transactions, m, kw).reduce((s, t) => s + t.amount, 0));
  const rows = investmentTransfers(st.transactions, flowMonth, kw);
  return `<section class="card">
    <div class="row between"><h2>투자 이체 흐름 <span class="muted small">편한가계부 · 최근 12개월</span></h2>${monthSelect('flow-month', months, flowMonth)}</div>
    ${barChart({ labels: recent.map((m) => `${+m.slice(5)}월`), series: [{ name: '투자 이체', values: totals, color: 'var(--c-accent)' }], height: 180 })}
    <div class="scroll"><table class="tbl"><thead><tr><th>날짜</th><th>출발 계좌</th><th>대상</th><th>내용</th><th class="r">금액</th></tr></thead>
    <tbody>${rows.map((t) => `<tr><td class="nowrap">${t.date.slice(0, 10)}</td><td>${esc(t.asset)}</td><td>${esc(t.category)}</td><td>${esc(t.description)}</td><td class="r nowrap">${won(t.amount)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">이 달에는 없습니다.</td></tr>'}</tbody></table></div>
  </section>`;
}
function bindInvestFlow() { const el = $('#flow-month'); if (el) el.onchange = (e) => { S.ui.flowMonth = e.target.value; renderApp(); }; }

// ───────── 전망·점검 ─────────
function findIssues() {
  const st = S.store, out = [];
  const list = snapSummaries();
  const last = list.at(-1);
  const fs = flowStats();
  if (last) {
    const { snap, sum } = last;
    for (const l of snap.loans || []) {
      if (!l.maturity) continue;
      const d = dday(l.maturity);
      if (d <= 180) out.push({ level: d <= 90 ? 'high' : 'warn', title: `${l.name} 만기 ${d >= 0 ? `D-${d}` : '지남'} (${l.maturity})`, detail: `잔액 ${won(l.balance)}, 금리 ${l.rate ?? '-'}%. 연장·상환 자금 계획을 확인하세요. 현재 유동자산 ${man(sum.liquid)}원.` });
    }
    const minus = (snap.loans || []).filter((l) => /마이너스/.test(l.name) && l.balance > 0);
    for (const l of minus) out.push({ level: 'warn', title: `마이너스통장 ${man(l.balance)}원 사용 중`, detail: `금리 ${l.rate}% · 월 이자 약 ${won((l.balance * l.rate) / 1200)}. 유동자산이나 저금리 예금으로 먼저 줄이면 이자 절감 효과가 확실합니다.` });
    const cover = fs.expense ? sum.liquid / fs.expense : null;
    if (cover != null && cover < 3) out.push({ level: 'warn', title: `비상금이 월 지출의 ${cover.toFixed(1)}개월분`, detail: `유동자산 ${man(sum.liquid)}원 / 월평균 지출 ${man(fs.expense)}원. 보통 3~6개월분을 권장합니다.` });
    if (sum.invest.pct != null && sum.invest.pct <= -20) out.push({ level: 'warn', title: `주식 누적 수익률 ${signPct(sum.invest.pct)}`, detail: `원금 ${man(sum.invest.principal)} → 평가 ${man(sum.invest.value)}. 증권사 앱의 매입금액과 한 번 대조해 원금 기준을 확인하세요.` });
    const bad = snap.holdings.filter((h) => h.returnPct != null && h.returnPct <= -50);
    if (bad.length) out.push({ level: 'info', title: `-50% 이하 종목 ${bad.length}개`, detail: esc(bad.slice(0, 8).map((h) => h.name).join(', ')) + (bad.length > 8 ? ' 외' : '') });
    const small = sum.items.filter((i) => i.side === 'asset' && ['현금성', '투자'].includes(i.group) && i.amount > 0 && i.amount < 10000 && i.kind !== '종목');
    if (small.length >= 5) out.push({ level: 'info', title: `잔액 1만원 미만 계좌 ${small.length}개`, detail: '안 쓰는 계좌는 어카운트인포에서 잔고 이전·해지로 정리하면 관리가 쉬워집니다.' });
    if (sum.assets && sum.groups.부동산 / sum.assets > 0.8) out.push({ level: 'info', title: `총자산 중 부동산 ${pct((sum.groups.부동산 / sum.assets) * 100)}`, detail: '자산이 부동산에 집중되어 있어 현금화가 어렵습니다. 만기 자금은 금융자산 기준으로 따로 확인하세요.' });
    const age = Math.floor((Date.parse(today()) - Date.parse(snap.exportedAt)) / 864e5);
    if (age > 40) out.push({ level: 'info', title: `뱅크샐러드 데이터가 ${age}일 지났습니다`, detail: '이번 달 내보내기 파일을 넣어 주세요.' });
  }
  if (fs.months >= 3) {
    const r3 = fs.last.slice(-3), rate = r3.reduce((s, r) => s + r.savingRate, 0) / r3.length;
    if (rate < 10) out.push({ level: 'warn', title: `최근 3개월 평균 저축률 ${pct(rate)}`, detail: '수입 대비 남는 돈이 10% 미만입니다. 소비 화면에서 늘어난 분류를 확인하세요.' });
    const lastM = fs.last.at(-1), base = fs.last.slice(0, -1);
    const avgE = base.reduce((s, r) => s + r.expense, 0) / Math.max(1, base.length);
    if (lastM && avgE && lastM.expense > avgE * 1.3) out.push({ level: 'info', title: `${monthLabel(lastM.month)} 지출이 평소보다 ${pct((lastM.expense / avgE - 1) * 100)} 많음`, detail: `${won(lastM.expense)} (직전 평균 ${won(avgE)})` });
  }
  if (st.transactions.length) {
    const from = `${+today().slice(0, 4) - 1}${today().slice(4, 7)}`;
    const inc = st.transactions.filter((t) => t.type === '수입' && t.month >= from && !st.flags[t.id]?.nonIncome);
    const big = inc.filter((t) => t.amount >= Math.max(10000000, fs.income * 1.5));
    if (big.length) out.push({ level: 'warn', title: `수입에 일회성 큰 입금 ${big.length}건이 포함됨`, detail: `${esc(big.slice(0, 4).map((t) => `${t.date.slice(0, 10)} ${t.description || t.subcategory} ${man(t.amount)}`).join(', '))}. 보증금·대출 실행처럼 소득이 아니면 <b>거래</b> 화면에서 '소득 아님'을 체크하세요. 평균 수입·저축과 미래 추정이 부풀려집니다.` });
    const lastTx = st.transactions.at(-1).date.slice(0, 10);
    const gap = Math.floor((Date.parse(today()) - Date.parse(lastTx)) / 864e5);
    if (gap > 35) out.push({ level: 'info', title: `가계부 마지막 거래가 ${gap}일 전(${lastTx})`, detail: '편한가계부 백업을 다시 가져오면 최신 내역이 반영됩니다.' });
  }
  const order = { high: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

function viewOutlook(main, part = 'all') {
  const list = snapSummaries();
  const last = list.at(-1)?.sum;
  const fs = flowStats();
  const issues = findIssues();
  const P = (S.ui.proj ||= { save: Math.max(0, Math.round(fs.saving / 10000)), ret: 5, years: 10, goal: 0 });
  const net = last ? last.net : 0;
  const investV = last ? last.groups.투자 + last.groups.연금 : 0;
  const scen = [{ name: '보수 (연 2%)', r: 2, color: 'var(--c-trf)' }, { name: `기준 (연 ${P.ret}%)`, r: P.ret, color: 'var(--brand)' }, { name: '낙관 (연 8%)', r: 8, color: 'var(--c-accent)' }];
  const proj = scen.map((s) => projectNetWorth({ net, investValue: investV, monthlySave: P.save * 10000, annualReturn: s.r, years: P.years }));
  const goalYear = P.goal ? proj[1].find((p) => p.net >= P.goal * 1e8)?.year : null;
  const loans = list.at(-1)?.snap.loans || [];
  const mi = monthlyInterest(loans);
  const lv = { high: '긴급', warn: '주의', info: '참고' };
  const showIssues = part !== 'future', showFuture = part !== 'issues';
  main.innerHTML = `
  <header class="page-head"><h1>전망·점검</h1></header>
  ${showIssues ? `<section class="card">
    <h2>점검 결과 <span class="muted small">${issues.length}건</span></h2>
    ${issues.length ? `<ul class="issues">${issues.map((i) => `<li class="iss ${i.level}"><span class="iss-lv">${lv[i.level]}</span><div><b>${esc(i.title)}</b><div class="muted small">${i.detail}</div></div></li>`).join('')}</ul>` : '<p class="muted">지금 눈에 띄는 문제는 없습니다.</p>'}
  </section>
  <div class="grid2">
    <section class="card">
      <h2>월 현금흐름 체력 <span class="muted small">최근 ${fs.months}개월 평균</span></h2>
      <table class="tbl num"><tbody>
        <tr><td>월평균 수입</td><td>${won(fs.income)}</td></tr>
        <tr><td>월평균 지출</td><td>${won(fs.expense)}</td></tr>
        <tr class="sel"><td><b>월평균 저축 (수입−지출)</b></td><td><b class="${fs.saving < 0 ? 'neg' : ''}">${won(fs.saving)}</b></td></tr>
        <tr><td>평균 저축률</td><td>${pct(fs.rate)}</td></tr>
        <tr><td>대출 월 이자(추정)</td><td class="neg">${won(mi)}</td></tr>
        <tr><td>저축 대비 이자 부담</td><td>${fs.saving > 0 ? pct((mi / fs.saving) * 100) : '-'}</td></tr>
      </tbody></table>
      <p class="muted small">가계부 지출에 이미 대출 이자가 포함되어 있을 수 있습니다. 이 표는 부담 규모를 보는 참고용입니다.</p>
    </section>
    <section class="card">
      <h2>다가오는 일정</h2>
      <ul class="facts">${loans.filter((l) => l.maturity).sort((a, b) => a.maturity.localeCompare(b.maturity)).map((l) => `<li><b>${l.maturity}</b> ${esc(l.name)} 만기 · ${man(l.balance)}원 <span class="pill ${dday(l.maturity) <= 180 ? 'neg' : ''}">D-${dday(l.maturity)}</span></li>`).join('') || '<li class="muted">대출 만기 정보가 없습니다.</li>'}
      ${(list.at(-1)?.snap.insurance || []).filter((i) => i.end && dday(i.end) <= 365 && dday(i.end) >= 0).map((i) => `<li><b>${i.end}</b> ${esc(i.name)} 보험 만기·갱신</li>`).join('')}</ul>
    </section>
  </div>` : ''}
  ${showFuture ? `<section class="card">
    <h2>순자산 미래 추정</h2>
    <form id="proj-form" class="inline-form">
      <label>월 저축·투자액 (만원)<input name="save" type="number" value="${P.save}" step="10"></label>
      <label>기준 연 수익률 (%)<input name="ret" type="number" value="${P.ret}" step="0.5"></label>
      <label>기간 (년)<input name="years" type="number" value="${P.years}" min="1" max="30"></label>
      <label>목표 순자산 (억원)<input name="goal" type="number" value="${P.goal || ''}" step="0.5" placeholder="선택"></label>
      <button>다시 계산</button>
    </form>
    ${last ? `${lineChart({ labels: proj[0].map((p) => (p.year ? `${p.year}년 후` : '현재')), series: scen.map((s, i) => ({ name: s.name, values: proj[i].map((p) => p.net), color: s.color })) })}
    <table class="tbl num mt"><thead><tr><th>시나리오</th>${[1, 3, 5, P.years].filter((v, i, a) => v <= P.years && a.indexOf(v) === i).map((y) => `<th>${y}년 후</th>`).join('')}</tr></thead>
    <tbody>${scen.map((s, i) => `<tr><td>${esc(s.name)}</td>${[1, 3, 5, P.years].filter((v, j, a) => v <= P.years && a.indexOf(v) === j).map((y) => `<td>${man(proj[i][y].net)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${P.goal ? `<p class="note">${goalYear != null ? `기준 시나리오로 약 <b>${goalYear}년 후</b> 목표 ${P.goal}억원에 도달합니다.` : `기준 시나리오로는 ${P.years}년 안에 목표 ${P.goal}억원에 도달하지 못합니다.`}</p>` : ''}
    <p class="muted small">현재 순자산 ${man(net)}원에서 출발해, 매달 저축액이 금융투자 자산(현재 ${man(investV)}원)에 더해지고 그 부분만 수익률로 불어난다고 가정합니다. 부동산 시세·대출 잔액은 그대로 둡니다. 세금·물가는 반영하지 않은 단순 추정입니다.</p>` : '<p class="muted">뱅크샐러드 데이터를 넣으면 현재 순자산에서 출발하는 추정이 그려집니다.</p>'}
  </section>` : ''}`;
  if ($('#proj-form')) $('#proj-form').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    S.ui.proj = { save: Number(f.save.value) || 0, ret: Number(f.ret.value) || 0, years: Math.max(1, Math.min(30, Number(f.years.value) || 10)), goal: Number(f.goal.value) || 0 };
    renderApp();
  };
}

// ───────── 분류 점검 (뱅샐 가계부를 뱅샐 앱에서 고칠 목록) ─────────
const RV_KIND = { income: '수입 누락', expense: '지출 누락', uncat: '미분류 지출', inconsistent: '분류 일관성', tidy: '정리', invest: '투자 이체', unlinked: '계좌 연결', 'check-in': '확인 필요', 'check-out': '확인 필요' };
const RV_FILTER = [['all', '전체'], ['income', '수입 누락'], ['expense', '지출 누락'], ['uncat', '미분류 지출'], ['tidy', '정리·일관성'], ['unlinked', '계좌 연결'], ['check', '확인 필요']];
const RV_GROUP = { income: 'income', expense: 'expense', uncat: 'uncat', inconsistent: 'tidy', tidy: 'tidy', invest: 'tidy', unlinked: 'unlinked', 'check-in': 'check', 'check-out': 'check' };
let rvCache = { key: '', a: null };
function ledgerAnalysis() {
  const st = S.store;
  const key = `${st.bsLedger.length}␟${st.bsLedgerAt}␟${st.settings.ledgerOwner || ''}`;
  if (rvCache.key !== key) rvCache = { key, a: analyzeLedger(st.bsLedger, { owner: st.settings.ledgerOwner || '' }) };
  return rvCache.a;
}
function viewReview(main) {
  const st = S.store;
  if (!st.bsLedger.length) {
    main.innerHTML = `<header class="page-head"><h1>분류 점검</h1></header>
    <section class="card"><h2>뱅크샐러드 가계부 내역이 없습니다</h2>
    <p class="muted">뱅샐 내보내기 파일(ZIP)을 <b>설정 → 데이터 넣기</b>에 다시 넣으면 '가계부 내역' 시트를 읽어, 뱅샐 앱에서 고쳐야 할 분류를 우선순위대로 알려 드립니다. (v0.5.1 이전에 넣은 파일은 가계부 내역을 저장하지 않았습니다.)</p>
    <button class="primary" id="go-data">데이터 넣기로 가기</button></section>`;
    $('#go-data').onclick = () => { S.view = 'data'; renderApp(); };
    return;
  }
  const mode = S.ui.rvMode || 'todo';
  const modeSeg = `<div class="seg rv-modeseg"><button data-mode2="todo" class="${mode === 'todo' ? 'on' : ''}">조치 목록</button><button data-mode2="guide" class="${mode === 'guide' ? 'on' : ''}">편한가계부 기준 가이드</button></div>`;
  const bindMode = () => { main.querySelector('.rv-modeseg').onclick = (e) => { const b = e.target.closest('[data-mode2]'); if (b) { S.ui.rvMode = b.dataset.mode2; renderApp(); } }; };
  if (mode === 'guide') {
    main.innerHTML = `<header class="page-head"><h1>분류 점검</h1>${modeSeg}</header>
    <p class="muted">편한가계부 분류를 기준으로, 같은 거래를 뱅샐이 어떻게 분류하고 있는지 맞춰 보고 뱅샐에서 무엇을 설정하면 되는지 정리했습니다. 왼쪽에서 분류를 고르면 오른쪽에 설명이 나옵니다.</p>
    ${guideHtml()}`;
    bindMode(); bindGuide(); return;
  }
  const A = ledgerAnalysis();
  const f = S.ui.rvFilter || 'all', showDone = !!S.ui.rvDone;
  const isDone = (it) => !!st.bsReview[it.id];
  const reappeared = (it) => isDone(it) && st.bsLedgerAt && st.bsReview[it.id].at < st.bsLedgerAt;
  const open = A.items.filter((i) => !isDone(i));
  const list = A.items.filter((i) => (f === 'all' || RV_GROUP[i.kind] === f) && (showDone || !isDone(i) || reappeared(i)));
  const cnt = (g) => open.filter((i) => g === 'all' || RV_GROUP[i.kind] === g).length;
  const lv = { high: '필수', warn: '권장', info: '참고' };
  const sgn = (a) => `${a > 0 ? '+' : ''}${nf.format(Math.round(a))}`;
  // 편한가계부 대비 월별
  const lm = ledgerMonthly(st.bsLedger);
  const mm = new Map(monthlyCashflow(st.transactions, st.flags).map((r) => [r.month, r]));
  const both = lm.filter((r) => mm.has(r.month)).slice(-12);
  const cats = A.categories;
  main.innerHTML = `
  <header class="page-head"><h1>분류 점검</h1>${modeSeg}</header>
  <p class="muted small">뱅샐 가계부 ${A.stats.from} ~ ${A.stats.to} · ${nf.format(A.stats.rows)}건</p>
  <p class="muted">뱅샐 앱에서 고치면 좋은 분류를 영향이 큰 순서로 보여줍니다. 폰에서 고친 뒤 '조정함'을 체크하고, 다음에 내보낸 파일이 들어오면 다시 점검합니다.</p>
  <section class="kpis">
    <div class="kpi hero"><div class="k-label">분류 완성도</div><div class="k-val">${A.stats.score.toFixed(0)}점</div><span class="delta">수입·지출 금액 중 제대로 분류된 비중</span></div>
    <div class="kpi"><div class="k-label">남은 조치</div><div class="k-val ${open.filter((i) => i.level === 'high').length ? 'warn' : ''}">${open.length}건</div><span class="delta">필수 ${open.filter((i) => i.level === 'high').length} · 권장 ${open.filter((i) => i.level === 'warn').length} · 참고 ${open.filter((i) => i.level === 'info').length}</span></div>
    <div class="kpi"><div class="k-label">내 계좌 간 이동 자동 판정</div><div class="k-val">${A.stats.pairedPct.toFixed(0)}%</div><span class="delta">이체 ${nf.format(A.stats.transfers)}건 중 ${nf.format(A.stats.paired)}건 · 손댈 필요 없음</span></div>
    <div class="kpi"><div class="k-label">미분류 지출</div><div class="k-val ${A.stats.uncatCount ? 'warn' : ''}">${man(A.stats.uncatExpense)}원</div><span class="delta">${A.stats.uncatCount}건</span></div>
  </section>
  <div class="row between mb">
    <div class="seg wrap">${RV_FILTER.map(([k, l]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l} <span class="muted">${cnt(k)}</span></button>`).join('')}</div>
    <label class="check inline"><input type="checkbox" id="rv-done" ${showDone ? 'checked' : ''}> 조정한 항목도 보기</label>
  </div>
  <section class="rv-list">${list.slice(0, S.ui.rvLimit || 20).map((it) => `
    <article class="rv-item ${it.level} ${isDone(it) ? 'done' : ''}">
      <div class="rv-top"><span class="rv-lv ${it.level}">${lv[it.level]}</span><span class="pill">${RV_KIND[it.kind]}</span>${reappeared(it) ? '<span class="pill neg">최신 파일에도 그대로</span>' : ''}
        ${Sync.viewOnly() ? '' : `<label class="check inline rv-check"><input type="checkbox" data-id="${it.id}" ${isDone(it) ? 'checked' : ''}> 뱅샐에서 조정함</label>`}</div>
      <h3>${esc(it.title)}</h3>
      <div class="rv-meta">${it.count}건 · ${won(it.total)} · 최근 ${it.last} · 지금: ${esc(it.current)}</div>
      <div class="rv-sug">추천 <span class="chip">${esc(it.suggest)}</span></div>
      <p class="rv-act">${it.action}</p>
      ${it.examples?.length ? `<details><summary>최근 내역 ${it.examples.length}건</summary><table class="tbl"><tbody>${it.examples.map((x) => `<tr><td class="nowrap">${x.d}</td><td>${esc(x.n)}</td><td class="r nowrap ${x.a < 0 ? 'neg' : 'pos'}">${sgn(x.a)}</td><td class="muted small">${esc(x.p)}</td><td class="muted small nowrap">${esc(x.c)}</td></tr>`).join('')}</tbody></table></details>` : ''}
    </article>`).join('') || '<section class="card"><p class="muted">이 조건에 맞는 항목이 없습니다.</p></section>'}${list.length > (S.ui.rvLimit || 20) ? `<button class="link" id="rv-more">더 보기 (${list.length - (S.ui.rvLimit || 20)}건 남음)</button>` : ''}</section>
  <div class="grid2 mt">
    <section class="card"><h2>지출 분류 구조 <span class="muted small">미분류 제외</span></h2>
      ${hbars(cats.slice(0, 12).map((c) => ({ name: c.name, amount: c.total })))}
      ${A.structure.length ? `<ul class="issues mt">${A.structure.map((x) => `<li class="iss ${x.level}"><span class="iss-lv">${x.level === 'warn' ? '권장' : '참고'}</span><div class="small">${esc(x.text)}</div></li>`).join('')}</ul>` : ''}
    </section>
    <section class="card"><h2>편한가계부와 월별 비교 <span class="muted small">뱅샐은 '이체' 제외 그대로</span></h2>
      ${both.length ? `<div class="scroll"><table class="tbl num"><thead><tr><th>월</th><th>수입 편한</th><th>수입 뱅샐</th><th>지출 편한</th><th>지출 뱅샐</th></tr></thead>
      <tbody>${[...both].reverse().map((r) => { const m = mm.get(r.month); return `<tr><td>${r.month.replace('-', '.')}</td><td>${man(m.income)}</td><td class="${r.income < m.income * 0.8 ? 'warn' : ''}">${man(r.income)}</td><td>${man(m.expense)}</td><td class="${r.expense < m.expense * 0.8 ? 'warn' : ''}">${man(r.expense)}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="muted small">뱅샐 숫자가 편한가계부보다 많이 작으면(노란색) 이체로 잡힌 수입·지출이 남아 있다는 뜻입니다. 위 목록을 고칠수록 두 숫자가 가까워지고, 충분히 가까워지면 뱅샐만으로 전환할 수 있습니다.</p>` : '<p class="muted">겹치는 달의 편한가계부 데이터가 없어 비교할 수 없습니다.</p>'}
      <form id="owner-form" class="inline-form mt"><label>이체 내용에 나오는 본인 이름<input name="owner" value="${esc(st.settings.ledgerOwner || A.ownerGuess)}" placeholder="자동 추정"></label><button>적용</button></form>
      <p class="muted small">본인 이름이 들어간 이체 중 짝이 없는 것은 '뱅샐에 연결 안 된 내 계좌'로 판단합니다.</p>
    </section>
  </div>`;
  bindMode();
  main.querySelector('.seg.wrap').onclick = (e) => { const b = e.target.closest('[data-f]'); if (b) { S.ui.rvFilter = b.dataset.f; S.ui.rvLimit = 20; renderApp(); } };
  if ($('#rv-more')) $('#rv-more').onclick = () => { S.ui.rvLimit = (S.ui.rvLimit || 20) + 30; renderApp(); };
  $('#rv-done').onchange = (e) => { S.ui.rvDone = e.target.checked; renderApp(); };
  main.querySelector('.rv-list').onchange = async (e) => {
    const id = e.target.dataset.id;
    if (!id) return;
    if (e.target.checked) st.bsReview[id] = { at: new Date().toISOString() }; else delete st.bsReview[id];
    await persist(); renderApp();
  };
  $('#owner-form').onsubmit = async (e) => { e.preventDefault(); st.settings.ledgerOwner = e.target.owner.value.trim(); await persist(); renderApp(); };
}

// ───────── 편한가계부 기준 뱅샐 분류 가이드 ─────────
let cmCache = { key: '', c: null };
function crossMap() {
  const st = S.store;
  const key = `${st.bsLedger.length}␟${st.bsLedgerAt}␟${st.transactions.length}␟${st.imports.length}`;
  if (cmCache.key !== key) cmCache = { key, c: crossMapCategories(st.transactions, st.bsLedger) };
  return cmCache.c;
}
const GUIDE_LV = { high: ['필수 조정', 'high'], warn: ['통일 권장', 'warn'], ok: ['그대로 OK', 'ok'] };
function guideHtml() {
  const C = crossMap();
  const gs = C.groups.filter((g) => g.type !== '이체' || true);
  if (!gs.length || !C.total) return `<section class="card"><p class="muted">뱅샐 가계부 기간(${esc(C.from || '-')} ~ ${esc(C.to || '-')})과 겹치는 편한가계부 거래가 없어 비교할 수 없습니다.</p></section>`;
  if (!S.ui.gCat || !gs.some((g) => `${g.type}|${g.cat}` === S.ui.gCat)) S.ui.gCat = `${gs[0].type}|${gs[0].cat}`;
  const g = gs.find((x) => `${x.type}|${x.cat}` === S.ui.gCat);
  const lvOf = (x) => (x.matched ? GUIDE_LV[x.level] : ['뱅샐에 없음', 'warn']);
  const newCats = gs.filter((x) => x.type === '지출' && x.advice.includes('새로 만들어')).map((x) => x.cat);
  const steps = [
    gs.some((x) => x.type === '수입' && x.level === 'high') && `수입: ${gs.filter((x) => x.type === '수입' && x.level === 'high').map((x) => `'${x.cat}'`).join(', ')} 입금을 뱅샐에서 <b>유형 '수입'</b>으로 바꾸기`,
    gs.some((x) => x.type === '지출' && x.level === 'high') && `지출: ${gs.filter((x) => x.type === '지출' && x.level === 'high').map((x) => `'${x.cat}'`).join(', ')}에 해당하는 이체를 <b>유형 '지출'</b>로 바꾸기`,
    gs.some((x) => x.level === 'warn' && x.matched) && `분류 통일: ${gs.filter((x) => x.level === 'warn' && x.matched).map((x) => `'${x.cat}'`).join(', ')}가 뱅샐에서 여러 분류로 흩어져 있으니 한 분류로 모으기`,
    newCats.length && `원하면 뱅샐에 편한가계부와 같은 이름의 분류 만들기: ${newCats.map((c) => `'${c}'`).join(', ')}`,
    '편한가계부 소분류를 뱅샐 소분류로 만들어 두면 소비 분석을 같은 수준으로 볼 수 있습니다',
  ].filter(Boolean);
  const bsMax = Math.max(1, ...g.bs.map((b) => b.amount));
  return `
  <section class="card">
    <h2>뱅샐 분류 설정 순서 <span class="muted small">편한가계부 ${nf.format(C.total)}건 중 ${nf.format(C.matched)}건(${Math.round((C.matched / C.total) * 100)}%)을 뱅샐 거래와 맞춰 본 결과 · ${C.from} ~ ${C.to}</span></h2>
    <ol class="steps">${steps.map((x) => `<li>${x}</li>`).join('')}</ol>
  </section>
  <div class="split">
    <section class="card flush list-pane">
      ${['수입', '지출', '이체'].map((t) => gs.some((x) => x.type === t) ? `<div class="lp-head">${t}</div>${gs.filter((x) => x.type === t).map((x) => { const [l, c] = lvOf(x); return `<button class="lp-item ${S.ui.gCat === `${x.type}|${x.cat}` ? 'on' : ''}" data-g="${esc(`${x.type}|${x.cat}`)}"><span class="lp-name">${esc(x.cat)}</span><span class="lp-amt">${man(x.amount)}</span><span class="gl ${c}">${l}</span></button>`; }).join('')}` : '').join('')}
    </section>
    <section class="card detail-pane">
      <div class="row between"><h2>${esc(g.type)} · ${esc(g.cat)}</h2><span class="gl ${lvOf(g)[1]}">${lvOf(g)[0]}</span></div>
      <p class="muted small">편한가계부 ${g.count}건 · ${won(g.amount)} · 뱅샐에서 같은 거래 ${g.matched}건(${Math.round(g.matchedPct)}%) 찾음</p>
      <p class="note ${g.level === 'high' ? 'warn' : ''}">${esc(g.advice)}</p>
      ${g.target ? `<p>뱅샐 권장 설정: <span class="chip">유형 ${esc(g.type)}</span> <span class="chip">분류 ${esc(g.target)}</span></p>` : ''}
      ${g.bs.length ? `<h3 class="mt">뱅샐은 지금 이렇게 분류하고 있음</h3><div class="hbars">${g.bs.slice(0, 8).map((b) => `<div class="hbar static"><span class="hb-name ${b.t !== g.type ? 'warn' : ''}">${esc(b.t)} · ${esc(b.c)}</span><span class="hb-track"><span class="hb-fill" style="width:${(b.amount / bsMax) * 100}%;${b.t !== g.type ? 'background:var(--warn)' : ''}"></span></span><span class="hb-val">${won(b.amount)}</span><span class="hb-pct">${b.count}건</span></div>`).join('')}</div>` : ''}
      ${g.subs.length ? `<h3 class="mt">소분류별 대응</h3><div class="scroll"><table class="tbl"><thead><tr><th>편한가계부 소분류</th><th class="r">금액</th><th>뱅샐 현재(주로)</th><th>뱅샐에 만들 소분류</th></tr></thead>
      <tbody>${g.subs.map((s) => `<tr><td>${esc(s.name)}</td><td class="r nowrap">${won(s.amount)}</td><td class="${s.bsTop.startsWith(g.type) ? '' : 'warn'}">${esc(s.bsTop)}</td><td>${s.name === '미분류' ? '-' : `${esc(g.target || g.bs[0]?.c || '')} › ${esc(s.name)}`}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${g.examples.length ? `<details class="mt"><summary>유형이 다르게 잡힌 거래 ${g.examples.length}건 보기</summary><table class="tbl"><tbody>${g.examples.map((x) => `<tr><td class="nowrap">${x.d}</td><td>${esc(x.n)}</td><td class="r nowrap">${won(x.a)}</td><td class="muted small">${esc(x.mine)}</td><td class="small warn nowrap">뱅샐 ${esc(x.bs)}</td></tr>`).join('')}</tbody></table></details>` : ''}
    </section>
  </div>`;
}
function bindGuide() {
  const lp = $('.list-pane');
  if (lp) lp.onclick = (e) => { const b = e.target.closest('[data-g]'); if (b) { S.ui.gCat = b.dataset.g; renderApp(); if (window.innerWidth < 860) $('.detail-pane')?.scrollIntoView({ block: 'start' }); } };
}
/** 소비 화면용: 편한가계부 분류 하나에 대한 뱅샐 대응 한 줄 */
function spendGuideNote(cat) {
  if (!S.store.bsLedger.length || !cat) return '';
  const g = crossMap().groups.find((x) => x.type === '지출' && x.cat === cat);
  if (!g || !g.matched) return '';
  return `<div class="note ${g.level === 'high' ? 'warn' : ''} mt-s"><b>뱅샐에서는</b> ${g.bs.slice(0, 3).map((b) => `${esc(b.t)}·${esc(b.c)} ${Math.round((b.amount / g.bs.reduce((s, x) => s + x.amount, 0)) * 100)}%`).join(', ')} · 권장: <b>${esc(g.target || g.bs[0].c)}</b> <button class="link" id="go-guide" data-g="${esc(`지출|${cat}`)}">분류 가이드 →</button></div>`;
}

// ───────── 고정 요약 패널 (넓은 화면 왼쪽 / 중간 화면 위쪽 띠 / 폰 위쪽 간단 띠) ─────────
function summaryPane() {
  const st = S.store;
  const list = st.snapshots.length ? snapSummaries() : [];
  const sc = list.map((x) => applyScope(x.sum));
  const last = sc.at(-1), prev = sc.at(-2);
  const flow = monthlyCashflow(st.transactions, st.flags);
  const cur = flow.at(-1);
  const issues = findIssues();
  const loans = list.at(-1)?.snap.loans || [];
  const next = loans.filter((l) => l.maturity && dday(l.maturity) >= 0).sort((a, b) => a.maturity.localeCompare(b.maturity))[0];
  const A = st.bsLedger.length ? ledgerAnalysis() : null;
  const openRv = A ? A.items.filter((i) => !st.bsReview[i.id]).length : 0;
  const lvName = { high: '긴급', warn: '주의', info: '참고' };
  return `
  ${last ? `<button class="pn pn-hero" data-go="asset"><span class="pn-k">순자산 · ${monthLabel(last.month)}${last.scoped ? ` · ${esc(scopeLabel())}` : ''}</span><span class="pn-v">${man(last.net)}원</span>${prev ? `<span class="pn-d ${last.net >= prev.net ? 'good' : 'bad'}">${signMan(last.net - prev.net)}</span>` : ''}</button>
  <div class="pn pn-grid">
    <button data-go="asset"><span class="pn-k">${last.scoped ? '범위 자산' : '총자산'}</span><span class="pn-s">${man(last.assets)}</span></button>
    <button data-go="asset"><span class="pn-k">부채</span><span class="pn-s neg">${man(last.debt)}</span></button>
    <button data-go="asset"><span class="pn-k">유동자산</span><span class="pn-s">${man(last.liquid)}</span></button>
    <button data-go="invest"><span class="pn-k">주식 손익</span><span class="pn-s ${last.invest.gain < 0 ? 'neg' : 'pos'}">${signPct(last.invest.pct)}</span></button>
  </div>` : `<button class="pn" data-go="data"><span class="pn-k">자산</span><span class="pn-s muted">뱅샐 파일을 넣으면 표시</span></button>`}
  ${cur ? `<button class="pn pn-month" data-go="home"><span class="pn-k">${monthLabel(cur.month)} 가계부</span>
    <span class="pn-row"><span>수입</span><b>${man(cur.income)}</b></span><span class="pn-row"><span>지출</span><b>${man(cur.expense)}</b></span>
    <span class="pn-row"><span>저축률</span><b class="${cur.savingRate < 10 ? 'warn' : ''}">${pct(cur.savingRate)}</b></span>
    <span class="pn-bar"><i style="width:${Math.min(100, cur.income ? (cur.expense / cur.income) * 100 : 0)}%"></i></span></button>` : ''}
  ${next ? `<button class="pn pn-due" data-go="outlook"><span class="pn-k">다음 만기</span><span class="pn-s">${esc(next.name.length > 14 ? next.name.slice(0, 14) + '…' : next.name)}</span><span class="pill ${dday(next.maturity) <= 180 ? 'neg' : ''}">D-${dday(next.maturity)}</span></button>` : ''}
  ${issues.length ? `<button class="pn pn-issues" data-go="outlook"><span class="pn-k">점검 ${issues.length}건</span>${issues.slice(0, 3).map((i) => `<span class="pn-iss ${i.level}"><em>${lvName[i.level]}</em>${esc(i.title.length > 26 ? i.title.slice(0, 26) + '…' : i.title)}</span>`).join('')}</button>` : ''}
  ${A ? `<button class="pn pn-rv" data-go="review"><span class="pn-k">뱅샐 분류 완성도</span><span class="pn-s">${A.stats.score.toFixed(0)}점</span><span class="muted small">남은 조치 ${openRv}건</span></button>` : ''}`;
}
function bindPane() {
  const p = $('.pane');
  if (p) p.onclick = (e) => { const b = e.target.closest('[data-go]'); if (b) { S.view = b.dataset.go; renderApp(); window.scrollTo(0, 0); } };
}

// ───────── 자산 보기 범위 (엑셀 필터처럼 자산군을 골라서 보기) ─────────
const SCOPE_PRESETS = [
  ['all', '전체', BS_GROUPS],
  ['noRE', '부동산 제외', BS_GROUPS.filter((g) => g !== '부동산')],
  ['fin', '금융자산만', BS_GROUPS.filter((g) => !['부동산', '차량·동산'].includes(g))],
  ['inv', '투자·연금만', ['투자', '연금']],
  ['cash', '현금성·저축만', ['현금성', '저축']],
];
// 보기 범위는 기기마다 따로 저장한다(드라이브 동기화로 덮어쓰이지 않게, 폰·PC가 서로 다른 범위로 볼 수 있게)
function assetScope() {
  const sc = S.profile?.assetScope || S.store.settings.assetScope;
  return sc && Array.isArray(sc.groups) ? sc : { preset: 'all', groups: [...BS_GROUPS], debt: true };
}
function scopeLabel() {
  const sc = assetScope();
  const p = SCOPE_PRESETS.find(([k]) => k === sc.preset);
  return `${p ? p[1] : `${sc.groups.length}개 자산군`}${sc.debt ? '' : ' · 부채 제외'}`;
}
function applyScope(sum) {
  const sc = assetScope();
  const groups = Object.fromEntries(BS_GROUPS.map((g) => [g, sc.groups.includes(g) ? sum.groups[g] : 0]));
  const assets = Object.values(groups).reduce((s, v) => s + v, 0);
  const debt = sc.debt ? sum.debt : 0;
  return { ...sum, groups, assets, debt, net: assets - debt, fullNet: sum.net, scoped: sc.preset !== 'all' || !sc.debt };
}
function scopeBar() {
  const sc = assetScope();
  return `<div class="scope">
    <span class="scope-k">보기 범위</span>
    <div class="seg">${SCOPE_PRESETS.map(([k, l]) => `<button data-sp="${k}" class="${sc.preset === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <details class="scope-more"><summary>직접 고르기</summary><div class="scope-box">
      ${BS_GROUPS.map((g) => `<label class="check inline"><input type="checkbox" data-sg="${g}" ${sc.groups.includes(g) ? 'checked' : ''}><i class="sw" style="background:${GROUP_COLOR[g]}"></i>${g}</label>`).join('')}
      <label class="check inline"><input type="checkbox" id="sc-debt" ${sc.debt ? 'checked' : ''}> 부채 차감</label>
    </div></details>
  </div>`;
}
function bindScopeBar() {
  const box = $('.scope');
  if (!box) return;
  const save = async (sc) => { S.profile.assetScope = sc; await DB.set(kP(), S.profile); renderApp(); };
  box.onclick = (e) => { const b = e.target.closest('[data-sp]'); if (b) { const p = SCOPE_PRESETS.find(([k]) => k === b.dataset.sp); save({ preset: p[0], groups: [...p[2]], debt: assetScope().debt }); } };
  box.onchange = (e) => {
    const sc = { ...assetScope() };
    if (e.target.id === 'sc-debt') sc.debt = e.target.checked;
    else if (e.target.dataset.sg) {
      const set = new Set(sc.groups);
      e.target.checked ? set.add(e.target.dataset.sg) : set.delete(e.target.dataset.sg);
      sc.groups = BS_GROUPS.filter((g) => set.has(g));
      sc.preset = SCOPE_PRESETS.find(([, , gs]) => gs.length === sc.groups.length && gs.every((g) => set.has(g)))?.[0] || 'custom';
    }
    save(sc);
  };
}

// ───────── 소비 흐름·경향 그래프 ─────────
function vStack({ labels, series, height = 230, compact = false }) {
  const narrow = window.innerWidth < 860 || compact;
  const W = narrow ? 400 : 760, H = narrow ? Math.round(height * 0.85) : height, L = narrow ? 54 : 60, R = 8, T = 12, B = 30;
  const totals = labels.map((_, i) => series.reduce((s, x) => s + Math.max(0, x.values[i] || 0), 0));
  const max = Math.max(1, ...totals), step = niceStep(max), top = Math.ceil(max / step) * step;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const gw = (W - L - R) / labels.length, bw = Math.min(34, gw * 0.7);
  let g = '';
  for (let v = 0; v <= top + 1e-6; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" class="tick" text-anchor="end">${man(v)}</text>`;
  labels.forEach((lab, i) => {
    const x = L + gw * i + (gw - bw) / 2;
    let acc = 0;
    for (const s of series) {
      const v = Math.max(0, s.values[i] || 0);
      if (v) g += `<rect x="${x}" y="${y(acc + v)}" width="${bw}" height="${y(acc) - y(acc + v)}" fill="${s.color}"><title>${esc(lab)} ${esc(s.name)} ${won(v)}</title></rect>`;
      acc += v;
    }
    g += `<text x="${x + bw / 2}" y="${H - 10}" class="tick" text-anchor="middle">${esc(lab)}</text>`;
  });
  return `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div><svg viewBox="0 0 ${W} ${H}" class="chart">${g}</svg>`;
}
const DEFAULT_FIXED = /주거|세금|금융|보험|통신|교육|양육|구독|관리비|월세/;
function fixedCats(all) { const s = S.store.settings.fixedCats; return Array.isArray(s) ? s : all.filter((c) => DEFAULT_FIXED.test(c)); }

function spendTrendsHtml(months) {
  const st = S.store;
  const exp = st.transactions.filter((t) => t.type === '지출');
  if (!exp.length) return '';
  const last12 = months.slice(-12);
  const lab = (m) => `${m.slice(2, 4)}.${m.slice(5)}`;
  const byMC = new Map();
  for (const t of exp) { const k = `${t.month}␟${t.category}`; byMC.set(k, (byMC.get(k) || 0) + t.amount); }
  const catTot = new Map();
  for (const t of exp) if (last12.includes(t.month)) catTot.set(t.category, (catTot.get(t.category) || 0) + t.amount);
  const cats = [...catTot.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const top6 = cats.slice(0, 6);
  const v = (m, c) => byMC.get(`${m}␟${c}`) || 0;

  // a) 이번 달 소비 속도
  const curM = months.at(-1), prevMs = months.slice(-7, -1);
  const dayOf = (t) => +t.date.slice(8, 10);
  const cum = (list) => { const a = Array(31).fill(0); for (const t of list) a[dayOf(t) - 1] += t.amount; for (let i = 1; i < 31; i++) a[i] += a[i - 1]; return a; };
  const curCum = cum(exp.filter((t) => t.month === curM));
  const lastDay = Math.max(1, ...exp.filter((t) => t.month === curM).map(dayOf));
  const avgCum = prevMs.length ? cum(exp.filter((t) => prevMs.includes(t.month))).map((x) => x / prevMs.length) : null;
  const paceDiff = avgCum ? curCum[lastDay - 1] - avgCum[lastDay - 1] : 0;

  // b) 히트맵
  const heatCats = cats.slice(0, 10);
  const heat = `<div class="scroll"><table class="heat"><thead><tr><th></th>${last12.map((m) => `<th>${lab(m)}</th>`).join('')}<th>평균</th></tr></thead><tbody>${heatCats.map((c) => {
    const vals = last12.map((m) => v(m, c)), mx = Math.max(1, ...vals), mn = Math.min(...vals), avg = vals.reduce((s, x) => s + x, 0) / vals.length;
    const k = (x) => (mx > mn ? (x - mn) / (mx - mn) : 0.25);
    return `<tr><th>${esc(c)}</th>${vals.map((x, i) => `<td style="background:rgba(200,85,61,${x ? k(x) * 0.8 + 0.06 : 0})" title="${esc(c)} ${lab(last12[i])} ${won(x)}" class="${x && k(x) > 0.6 ? 'hot' : ''}">${x ? Math.round(x / 1e4) : ''}</td>`).join('')}<td class="avg">${Math.round(avg / 1e4)}</td></tr>`;
  }).join('')}</tbody></table></div><p class="muted small">단위 만원 · 분류마다 자기 최댓값 기준으로 색이 진합니다(그 분류에서 지출이 많았던 달).</p>`;

  // c) 분류별 누적 막대
  const stackSeries = [...top6.map((c, i) => ({ name: c, values: last12.map((m) => v(m, c)), color: PALETTE[i] })), { name: '기타', values: last12.map((m) => cats.slice(6).reduce((s, c) => s + v(m, c), 0)), color: '#c0bdb5' }];

  // d) 고정비/변동비
  const fx = fixedCats(cats);
  const fixedV = last12.map((m) => cats.filter((c) => fx.includes(c)).reduce((s, c) => s + v(m, c), 0));
  const varV = last12.map((m) => cats.filter((c) => !fx.includes(c)).reduce((s, c) => s + v(m, c), 0));
  const avgF = fixedV.reduce((s, x) => s + x, 0) / Math.max(1, last12.length), avgV = varV.reduce((s, x) => s + x, 0) / Math.max(1, last12.length);

  // e) 요일별
  const wd = Array(7).fill(0), wn = new Set();
  for (const t of exp) if (last12.includes(t.month)) { const d = new Date(t.date.slice(0, 10) + 'T00:00:00Z'); wd[d.getUTCDay()] += t.amount; wn.add(t.date.slice(0, 10)); }
  const weeks = Math.max(1, last12.length * 4.345);
  const wdNames = ['일', '월', '화', '수', '목', '금', '토'];

  // f) 최근 3개월 vs 1년 전 같은 3개월
  const r3 = months.slice(-3);
  const ago = r3.map((m) => `${+m.slice(0, 4) - 1}${m.slice(4)}`);
  const hasAgo = ago.some((m) => months.includes(m));
  const yoy = hasAgo ? cats.slice(0, 10).map((c) => { const a = r3.reduce((s, m) => s + v(m, c), 0), b = ago.reduce((s, m) => s + v(m, c), 0); return { name: c, now: a, before: b, value: b ? (a / b - 1) * 100 : null }; }) : [];

  return `
  <h2 class="sec-title">소비 흐름·경향</h2>
  <div class="grid2">
    <section class="card"><h2>이번 달 소비 속도 <span class="muted small">${monthLabel(curM)} · 1일부터 누적</span></h2>
      ${lineChart({ labels: Array.from({ length: 31 }, (_, i) => `${i + 1}일`), series: [{ name: monthLabel(curM), values: curCum.map((x, i) => (i < lastDay ? x : null)), color: 'var(--c-expense)', area: true }, ...(avgCum ? [{ name: `직전 ${prevMs.length}개월 평균`, values: avgCum, color: 'var(--c-trf)', dash: true }] : [])], height: 220, compact: true })}
      ${avgCum ? `<p class="note ${paceDiff > 0 ? 'warn' : ''}">${lastDay}일까지 ${won(curCum[lastDay - 1])} 썼습니다. 평소 같은 날보다 <b>${paceDiff >= 0 ? '+' : ''}${man(paceDiff)}원</b>${paceDiff > 0 ? ' 빠른 속도입니다.' : ' 여유가 있습니다.'} 평소 한 달 전체 지출은 약 ${man(avgCum[30])}원입니다.</p>` : ''}
    </section>
    <section class="card"><h2>고정비 · 변동비 <span class="muted small">최근 12개월</span></h2>
      ${vStack({ labels: last12.map(lab), series: [{ name: '고정비', values: fixedV, color: '#8a6fb0' }, { name: '변동비', values: varV, color: '#c8553d' }], height: 220, compact: true })}
      <p class="muted small">월평균 고정비 <b>${man(avgF)}</b> · 변동비 <b>${man(avgV)}</b>. 고정비로 볼 분류를 눌러 바꿀 수 있습니다.</p>
      <div class="chips" id="fixed-chips">${cats.map((c) => `<button class="chipbtn ${fx.includes(c) ? 'on' : ''}" data-fc="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    </section>
  </div>
  <section class="card"><h2>분류 × 월 지출 지도 <span class="muted small">최근 12개월 · 상위 10개 분류</span></h2>${heat}</section>
  <div class="grid2">
    <section class="card"><h2>분류별 월 지출 구성</h2>${vStack({ labels: last12.map(lab), series: stackSeries, height: 240, compact: true })}</section>
    <section class="card"><h2>요일별 평균 지출 <span class="muted small">최근 12개월 · 주당</span></h2>
      ${barChart({ labels: wdNames, series: [{ name: '요일 평균', values: wd.map((x) => x / weeks), color: 'var(--c-accent)' }], height: 220, compact: true })}
      <p class="muted small">결제일 기준이라 카드 할부·자동이체가 몰린 요일이 커 보일 수 있습니다.</p>
    </section>
  </div>
  ${hasAgo ? `<section class="card"><h2>1년 전 같은 기간 대비 <span class="muted small">${monthLabel(r3[0])}~${monthLabel(r3.at(-1))} vs ${monthLabel(ago[0])}~${monthLabel(ago.at(-1))}</span></h2>
    <div class="grid2 inner"><div>${signedBars(yoy.map((x) => ({ name: x.name, value: x.value })), { invert: true })}</div>
    <table class="tbl num"><thead><tr><th>분류</th><th>1년 전</th><th>최근</th><th>차이</th></tr></thead><tbody>${yoy.map((x) => `<tr><td>${esc(x.name)}</td><td>${man(x.before)}</td><td>${man(x.now)}</td><td class="${x.now > x.before ? 'neg' : 'pos'}">${signMan(x.now - x.before)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
}
function bindSpendTrends() {
  const box = $('#fixed-chips');
  if (!box) return;
  box.onclick = async (e) => {
    const b = e.target.closest('[data-fc]');
    if (!b) return;
    const all = [...box.querySelectorAll('[data-fc]')].map((x) => x.dataset.fc);
    const set = new Set(fixedCats(all));
    set.has(b.dataset.fc) ? set.delete(b.dataset.fc) : set.add(b.dataset.fc);
    S.store.settings.fixedCats = [...set];
    await persist(); renderApp();
  };
}
