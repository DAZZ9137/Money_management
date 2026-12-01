// 과거 자산 흐름(추정 포함): 뱅샐 내역으로 복원한 월말 잔액 + 원가 기준 자산 구성을 홈·자산 추이와 계좌 잔액 화면에 보여 준다.

/** 실제 스냅샷 + 복원한 달을 합친 월별 흐름(계산이 무거워 내용이 바뀔 때만 다시 계산) */
function assetHistory() {
  const st = S.store;
  const eff = effectiveSnapshots(st.snapshots);
  const key = hashId([st.bsLedger.length, st.bsLedgerAt || '', eff.list.map((s) => `${s.month}@${s.exportedAt}`).join(','), JSON.stringify(st.bsConfig), JSON.stringify(st.estate || {}), st.broker.rows.length, st.broker.files.length, JSON.stringify(st.broker.flags).length].join('␟'));
  if (S.histCache?.key !== key) {
    // 증권사 거래내역 PDF가 있으면 그 계좌의 외부 순입금(달별)도 넘긴다
    const investFlows = st.broker.rows.length ? Object.fromEntries(Object.entries(brokerAnalysis().months).map(([k, a]) => [k, a.inExt - a.outExt])) : null;
    const h = buildHistory({ list: snapSummaries(), ledger: st.bsLedger, cfg: st.bsConfig, estate: st.estate || {}, investFlows });
    S.histCache = { key, h: { ...h, fixed: eff.fixed, snaps: eff.list } };
  }
  return S.histCache.h;
}
/** 자산 추이를 볼 수 있는 달: 실제 스냅샷 달 + 복원한 달 */
const assetMonths = () => [...new Set(assetHistory().points.map((p) => p.month))].sort();
const hasEstimate = (H) => H.points.some((p) => p.est);
const liquidOf = (s) => s.groups.현금성 + s.groups.저축;

/** 선택 기간의 구간별 대표 점(각 구간의 마지막 달) — 보기 범위 필터를 적용한다 */
function historyPoints(r, H) {
  const sel = H.points.filter((p) => p.month >= r.from && p.month <= r.to);
  return bucketsOf(sel.map((p) => p.month), r.unit).map((b) => {
    const p = [...sel].reverse().find((x) => b.months.includes(x.month));
    return { label: b.label, p, sum: applyScope(p.sum), cost: applyScope(p.cost) };
  });
}

/** 자산 화면 맨 위 안내: 스냅샷 기준월 바로잡음, 복원 범위, 복원하지 못한 이유 */
function historyNoteHtml(H) {
  const st = S.store, R = H.restore, out = [];
  if (H.fixed.length) {
    out.push(`<p class="note warn small">기준월이 내보낸 날과 다른 스냅샷 ${H.fixed.length}개(${H.fixed.map((f) => `${ymFull(f.label)} → ${ymFull(f.month)}`).join(', ')})를 <b>내보낸 달</b>로 바로잡아 표시합니다. 뱅샐 잔액은 고른 기간과 상관없이 내보낸 날의 값 하나뿐이라, 과거 연도 파일의 잔액도 지금 잔액입니다.</p>`);
  }
  if (R.ok) {
    out.push(`<p class="note small"><b>${ymFull(R.from)} ~ ${ymFull(R.to)}</b>은 뱅샐 가계부 내역으로 거꾸로 계산한 <b>추정값</b>입니다(은행·현금성·예적금은 내역 역산, 주식은 넣은 원금, 부동산은 매입가·보증금 기준). 실제 스냅샷은 ${H.snaps.map((s) => ymFull(s.month)).join(', ')}입니다.${R.notes.length ? ` <span class="warn">${esc(R.notes.join(' '))}</span>` : ''}${R.negatives.length ? ` <span class="warn">복원 잔액이 음수가 되는 계좌가 ${R.negatives.length}개 있어 내역이 일부 빠졌을 수 있습니다(추이 카드의 '추정 방식과 검증' 참고).</span>` : ''}</p>`);
  } else if (st.snapshots.length) {
    const why = !st.bsLedger.length ? '뱅샐 가계부 내역이 아직 없습니다. 내역이 들어 있는 뱅샐 ZIP(연도별 파일)을 넣으면 과거 월말 잔액을 복원합니다.' : R.stop;
    out.push(`<p class="note small">자산 추이는 지금 뱅샐 스냅샷이 있는 달(${H.snaps.map((s) => ymFull(s.month)).join(', ')})만 표시합니다. 뱅샐 잔액은 내보낸 날 기준 값 하나라 과거 달은 가계부 내역으로 거꾸로 계산해야 합니다. <span class="warn">${esc(why)}</span></p>`);
  }
  return out.join('');
}

/** 추정 방식·검증 요약(홈 추이 카드와 계좌 잔액 화면 공통) */
function restoreFactsHtml(H) {
  const st = S.store, R = H.restore;
  const led = R.accounts.filter((a) => a.method === 'ledger'), fix = R.accounts.filter((a) => a.method === 'static');
  const chk = R.checks.map((c) => `<li>검증 ${ymFull(c.fromMonth)} ← ${ymFull(c.toMonth)}: 뒤 스냅샷에서 거꾸로 계산한 잔액과 앞 스냅샷 실제 잔액의 차이 합 <b class="${c.base && c.abs / c.base > 0.02 ? 'warn' : ''}">${won(c.abs)}</b>${c.base ? ` (잔액 합의 ${((c.abs / c.base) * 100).toFixed(1)}%)` : ''}${c.rows[0] && Math.abs(c.rows[0].diff) >= 1 ? ` · 가장 큰 차이 ${esc(c.rows[0].name)} ${sMan(c.rows[0].diff)}` : ''}</li>`).join('');
  const un = R.unmatched.slice(0, 6);
  const own = H.holdings.filter((h) => h.kind === 'own'), lease = H.holdings.filter((h) => h.kind === 'lease');
  return `<ul class="facts small">
    <li>복원 범위 <b>${ymFull(R.from)} ~ ${ymFull(R.to)}</b> (${R.months.length}개월) · 뱅샐 내역 ${esc(R.ledgerFrom || '-')} ~ ${esc(R.ledgerTo || '-')} · ${nf.format(st.bsLedger.length)}건</li>
    <li>기준 잔액: ${H.snaps.map((s) => `${ymFull(s.month)} 스냅샷(추출 ${esc(fmtDateTime(s.exportedAt).slice(0, 10))})`).join(', ')}</li>
    <li>계좌 ${R.accounts.length}개 중 <b>${led.length}개</b>는 내역으로 역산, ${fix.length}개는 내역이 없어 현재 값 그대로${fix.length ? ` (${fix.slice(0, 4).map((a) => esc(a.name)).join(', ')}${fix.length > 4 ? ' 등' : ''})` : ''}</li>
    ${chk || '<li>검증: 실제 스냅샷이 한 시점뿐이라 아직 오차를 확인하지 못했습니다. 다음 달 뱅샐 파일을 넣으면 두 시점 사이 내역으로 자동 확인합니다.</li>'}
    ${un.length ? `<li>복원에서 뺀 결제수단 ${R.unmatched.length}개: ${un.map((u) => `${esc(u.name)}<span class="muted">(${esc(u.kind)})</span>`).join(', ')}${R.unmatched.length > un.length ? ' 등' : ''}. 해지한 계좌가 여기 있으면 그 계좌의 과거 잔액은 빠져 있습니다.</li>` : ''}
    <li>부동산: ${H.holdings.length ? `거래 이력 반영(보유 ${own.length}건${own.some((h) => h.to) ? ` · 그중 매도 ${own.filter((h) => h.to).length}건` : ''} · 거주 보증금 ${lease.length}건 · 지난 대출 ${H.holdings.flatMap((h) => h.loans).filter((l) => l.to).length}건)` : '<span class="warn">거래 이력이 없어 부동산·받은 보증금을 현재 값 그대로 두었습니다. 부동산 → 거래 이력에 매수·매도·전세를 넣으면 그 시점부터 반영합니다.</span>'}</li>
    <li>주식·연금: 과거 시세가 없어 <b>넣은 돈 기준</b>(은행에서 증권·연금으로 보낸 이체를 거꾸로 뺌${st.broker.rows.length ? ', 증권사 PDF의 외부 순입금과 달마다 견줘 큰 쪽' : ''})입니다. 받는 쪽이 증권사 이름으로 적히지 않은 이체는 놓칠 수 있고, 평가손익은 실제 스냅샷 달에만 반영됩니다.</li>
    ${R.negatives.length ? `<li class="warn">복원한 잔액이 음수가 되는 계좌 ${R.negatives.length}개: ${R.negatives.slice(0, 4).map((n) => `${esc(n.name)}(${ymFull(n.month)} ${man(n.min)})`).join(', ')}. 이 계좌에서 나간 돈의 내역이 뱅샐에 일부 빠져 있다는 뜻입니다(체크카드 결제가 카드 쪽에만 기록되는 경우 등). 이 계좌의 과거 잔액은 실제보다 낮게 나옵니다.</li>` : ''}
    ${R.notes.map((n) => `<li class="warn">${esc(n)}</li>`).join('')}
  </ul>`;
}

// ───────── 홈·자산: 순자산 추이(실제 + 추정) ─────────
function historyTrendHtml(r, H, shownGroups) {
  const mode = NW_MODES.some(([k]) => k === S.ui.nwMode) ? S.ui.nwMode : 'amt';
  const seg = `<div class="seg sm" id="nw-mode">${NW_MODES.map(([k, l]) => `<button data-nw="${k}" class="${k === mode ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const P = r.empty ? [] : historyPoints(r, H);
  if (!P.length) return `<section class="card"><h2>순자산 추이</h2>${seg}<p class="muted">선택한 기간에 자료가 없습니다. 기간을 넓혀 보세요.</p></section>`;
  const labels = P.map((x) => x.label), first = P[0].cost, sc = first.scoped;
  const nw = sc ? `순자산(${scopeLabel()})` : '순자산';
  let body;
  if (P.length < 2 && mode !== 'groups') body = '<p class="muted">기간 안에 점이 하나뿐입니다. 기간을 넓혀 보세요.</p>';
  else if (mode === 'amt') body = comboChart({ labels, lines: [
    { name: `${nw} · 추정(원가 기준)`, values: P.map((x) => x.cost.net), color: 'var(--brand)', dash: true, area: true },
    { name: `${nw} · 실제 스냅샷(시세 기준)`, values: P.map((x) => (x.p.est ? null : x.sum.net)), color: '#b7791f', span: true, big: true },
    { name: '현금성+저축(내역 복원)', values: P.map((x) => liquidOf(x.cost)), color: 'var(--c-accent)' },
    { name: '부채', values: P.map((x) => x.cost.debt), color: 'var(--c-expense)', dash: true }] });
  else if (mode === 'dAmt') body = comboChart({ labels, lines: [
    { name: `${nw} 증감(원가 기준)`, values: P.map((x) => x.cost.net - first.net), color: 'var(--brand)', area: true },
    { name: '현금성+저축 증감', values: P.map((x) => liquidOf(x.cost) - liquidOf(first)), color: 'var(--c-accent)' }] });
  else if (mode === 'dPct') body = comboChart({ labels, money: false, fmt: (v) => `${Math.round(v * 10) / 10}%`, lines: [
    { name: `${nw} 증감률(원가 기준)`, values: P.map((x) => (first.net ? (x.cost.net / Math.abs(first.net) - Math.sign(first.net)) * 100 : null)), color: 'var(--brand)', area: true },
    { name: '현금성+저축 증감률', values: P.map((x) => (liquidOf(first) ? (liquidOf(x.cost) / liquidOf(first) - 1) * 100 : null)), color: 'var(--c-accent)' }] });
  else if (mode === 'mbar') {
    const d = P.map((x, i) => (i ? x.cost.net - P[i - 1].cost.net : null)).slice(1);
    body = comboChart({ labels: labels.slice(1), bars: [{ name: `직전 구간 대비 ${nw} 증감(원가 기준)`, values: d, color: 'var(--c-income)', signColor: 'var(--c-expense)' }],
      lines: [{ name: '기간 누적 증감', values: d.reduce((a, v, i) => [...a, (a[i - 1] || 0) + v], []), color: 'var(--brand)' }], barAxis: 'left' });
  } else body = stackBars(labels, P.map((x) => x.cost.groups), shownGroups);
  const last = P.at(-1);
  const gap = !last.p.est ? last.sum.net - last.cost.net : null;
  return `<section class="card" id="hist-trend"><div class="row between wrap"><h2>순자산 추이 <span class="muted small">${labels[0]} ~ ${labels.at(-1)} · ${r.unit === 'm' ? '월별' : r.unit === 'q' ? '분기별' : '연도별'}(각 구간 마지막 달) · 추정 포함</span></h2>${seg}</div>${body}
    <p class="muted small">점선은 뱅샐 내역으로 거꾸로 계산한 <b>추정값(원가 기준)</b>, 굵은 점은 <b>실제 뱅샐 스냅샷(시세 기준)</b>입니다.${gap != null ? ` ${ym(last.p.month)}의 두 값 차이 <b class="${tone(gap)}">${sMan(gap)}원</b>은 부동산·주식의 평가손익(시세 − 원가)입니다.` : ''}${mode !== 'amt' ? ' 증감·구성은 기준을 맞추려고 모두 원가 기준으로 계산합니다.' : ''}</p>
    <details><summary>추정 방식과 검증 보기</summary>${restoreFactsHtml(H)}<button class="link" data-go-acc="1">계좌별 월말 잔액 보기 →</button></details>
  </section>`;
}

/** 시작·종료 시점 비교. 두 시점이 모두 실제 스냅샷이면 시세 기준, 하나라도 추정이면 원가 기준으로 맞춘다 */
function historyChangeHtml(r, H, shownGroups) {
  if (r.empty) return '';
  const before = H.points.filter((p) => p.month < r.from).at(-1);
  const inR = H.points.filter((p) => p.month >= r.from && p.month <= r.to);
  const A = before || inR[0], Z = inR.at(-1);
  if (!A || !Z) return '';
  const market = !A.est && !Z.est;
  const a = applyScope(market ? A.sum : A.cost), b = applyScope(market ? Z.sum : Z.cost);
  const same = A === Z;
  const between = flowStats().flow.filter((x) => x.month > A.month && x.month <= Z.month);
  const saved = between.reduce((s, x) => s + x.saving, 0);
  const dNet = b.net - a.net;
  const rows = [...shownGroups.map((g) => ({ name: g, d: b.groups[g] - a.groups[g] })), ...(assetScope().debt ? [{ name: '부채(감소가 +)', d: a.debt - b.debt }] : [])].filter((x) => Math.abs(x.d) >= 1);
  const max = Math.max(1, ...rows.map((x) => Math.abs(x.d)));
  const tag = (p) => (p.est ? '<span class="pill">추정</span>' : `<span class="pill on">실제 · 추출 ${esc(fmtDateTime(p.snap.exportedAt).slice(0, 10))}</span>`);
  const zGap = !Z.est && !market ? applyScope(Z.sum).net - b.net : null;
  const detail = A.est ? [...A.cost.detail].sort((x, y) => (x.side === y.side ? Math.abs(y.value) - Math.abs(x.value) : x.side === 'asset' ? -1 : 1)) : [];
  return `<section class="card">
    <h2>${b.scoped ? '보기 범위' : '순자산'} 변화 분석 <span class="muted small">${esc(scopeLabel())} · ${market ? '시세 기준(실제 스냅샷끼리)' : '원가 기준(추정 포함)'}</span></h2>
    <p class="small">선택 기간 <b>${ymFull(r.from)} ~ ${ymFull(r.to)}</b> → 비교 시점 ${monthLabel(A.month)} ${tag(A)} → ${monthLabel(Z.month)} ${tag(Z)}</p>
    ${same ? '<p class="muted">기간 안에 비교할 시점이 하나뿐입니다. 기간을 넓혀 보세요.</p>' : `
    <div class="kpis">
      <div class="kpi"><div class="k-label">시작 금액</div><div class="k-val">${man(a.net)}원</div><span class="delta">${ym(A.month)}${A.est ? ' · 추정' : ''}</span></div>
      <div class="kpi"><div class="k-label">종료 금액${market ? '' : ' (원가 기준)'}</div><div class="k-val">${man(b.net)}원</div><span class="delta">${ym(Z.month)}${zGap != null ? ` · 시세 기준 ${man(b.net + zGap)}` : ''}</span></div>
      <div class="kpi"><div class="k-label">증감액 · 증감률</div><div class="k-val ${tone(dNet)}">${sMan(dNet)}원</div><span class="delta">${sPct(a.net ? (dNet / Math.abs(a.net)) * 100 : null, 2)}</span></div>
      <div class="kpi"><div class="k-label">원인 나누기 (추정)</div><div class="k-val small-val">저축 ${sMan(saved)}</div><span class="delta">${market ? '평가·기타' : '매도 차익·기타'} ${sMan(dNet - saved)} · 가계부 ${between.length}개월</span></div>
    </div>
    <div class="sbars">${rows.map((x) => `<div class="sbar"><span class="sb-name">${esc(x.name)}</span><span class="sb-track"><span class="sb-mid"></span><span class="sb-fill ${x.d < 0 ? 'neg' : 'pos'}" style="${x.d < 0 ? 'right:50%' : 'left:50%'};width:${(Math.abs(x.d) / max) * 50}%"></span></span><span class="sb-val ${x.d < 0 ? 'neg' : 'pos'}">${sMan(x.d)}</span></div>`).join('')}</div>
    <p class="muted small">저축은 편한가계부 수입−지출 합계입니다. ${market ? '나머지는 주가·시세 변동과 가계부 누락 등을 합친 추정치입니다.' : '원가 기준에서는 주가·시세 변동이 빠지므로, 나머지는 부동산 매도 차익과 가계부에 없는 수입·지출, 복원 오차입니다.'}${zGap != null ? ` ${ym(Z.month)} 실제 스냅샷(시세 기준)은 원가 기준보다 <b class="${tone(zGap)}">${sMan(zGap)}원</b> 많습니다(평가손익).` : ''}</p>
    ${detail.length ? `<details><summary>${monthLabel(A.month)} 추정 내역 보기 (${detail.length}개 항목)</summary><div class="scroll"><table class="tbl num"><thead><tr><th>항목</th><th>금액</th><th>계산 방식</th></tr></thead><tbody>
      ${detail.map((d) => `<tr><td>${esc(d.name)} <span class="muted small">${d.side === 'debt' ? '부채' : esc(d.group)}</span></td><td class="nowrap ${d.side === 'debt' ? 'neg' : ''}">${d.side === 'debt' ? '−' : ''}${won(d.value)}</td><td class="muted small" style="text-align:left">${esc(d.how)}</td></tr>`).join('')}
      </tbody></table></div></details>` : ''}`}
  </section>`;
}
function bindHistory() {
  document.querySelectorAll('#main [data-go-acc]').forEach((b) => { b.onclick = () => go('cash', 'acc'); });
}

// ───────── 현금·소비 › 계좌 잔액: 과거 월말 잔액 ─────────
function restoreCardHtml() {
  const H = assetHistory(), R = H.restore, st = S.store;
  if (!R.ok) {
    const why = !st.bsLedger.length ? '뱅샐 가계부 내역이 아직 없습니다.' : R.stop || '복원할 수 있는 달이 없습니다.';
    return `<section class="card"><h2>과거 월말 잔액 <span class="muted small">뱅샐 내역으로 복원</span></h2>
      <p class="muted">뱅샐 내보내기의 잔액은 내보낸 날 값 하나뿐입니다. 연도별로 내보낸 뱅샐 ZIP의 <b>가계부 내역</b>이 있으면, 그 잔액에서 입출금을 거꾸로 빼 과거 월말 잔액을 계산합니다(분류가 정리되어 있지 않아도 됩니다).</p>
      <p class="note warn small">${esc(why)} 과거 연도 ZIP을 구글드라이브의 같은 폴더에 두고 '드라이브 새 파일 확인·반영'을 누르거나, 설정 → 데이터 넣기에 끌어다 놓으세요.</p></section>`;
  }
  const T = accountTable(H.snaps, R);
  const r = periodRange('acc', T.months, { def: 'all' });
  const B = bucketsOf(r.months, r.unit);
  const pick = (b) => b.months.at(-1);
  const cols = B.map((b) => ({ label: b.label, m: pick(b), est: T.est.has(pick(b)) }));
  const rows = T.rows.filter((a) => cols.some((c) => Math.round(a.values[c.m] || 0) !== 0));
  const tot = (m) => T.rows.reduce((s, a) => s + (a.dup && (a.values[m] || 0) < 0 ? 0 : a.values[m] || 0), 0);
  const top = [...rows].filter((a) => !a.dup).sort((x, y) => Math.abs(y.amount) - Math.abs(x.amount)).slice(0, 3);
  const colors = ['var(--c-accent)', '#8a6fb0', '#2b9aa8'];
  const cell = (v) => (v == null ? '<span class="muted">-</span>' : `<span class="${v < 0 ? 'neg' : ''}">${man(v)}</span>`);
  return `${periodBar(r, { what: '계좌 잔액' })}
  <section class="card" id="restore-card"><h2>과거 월말 잔액 <span class="muted small">현금성·저축 계좌 · 뱅샐 내역으로 복원 · ${ym(r.from)}~${ym(r.to)}</span></h2>
    ${cols.length > 1 ? comboChart({ labels: cols.map((c) => c.label), lines: [{ name: '현금성+저축 합계', values: cols.map((c) => tot(c.m)), color: 'var(--brand)', area: true },
      ...top.map((a, i) => ({ name: a.name, values: cols.map((c) => a.values[c.m]), color: colors[i], span: true }))] }) : '<p class="muted">기간 안에 점이 하나뿐입니다.</p>'}
    <div class="scroll mt-s"><table class="tbl num restore-tbl"><thead><tr><th>계좌</th>${cols.map((c) => `<th class="nowrap">${c.label}${c.est ? '' : ' <span class="pill on">실제</span>'}</th>`).join('')}</tr></thead>
      <tbody><tr class="sel"><td><b>합계</b> <span class="muted small">마이너스통장 제외</span></td>${cols.map((c) => `<td class="nowrap"><b>${man(tot(c.m))}</b></td>`).join('')}</tr>
      ${rows.map((a) => `<tr><td>${esc(a.name)} <span class="muted small">${esc(a.group)}${a.method === 'static' ? ' · 내역 없음(현재 값)' : ''}${a.negative ? ' · <span class="warn">내역 누락 의심</span>' : ''}${a.dup ? ' · 마이너스통장' : ''}${a.merged ? ' · 같은 이름 합산' : ''}</span></td>${cols.map((c) => `<td class="nowrap">${cell(a.values[c.m])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="muted small">각 구간 마지막 달의 월말 잔액. '실제'는 뱅샐 스냅샷, 나머지는 그 잔액에서 이후 입출금을 거꾸로 뺀 값입니다. 은행 앱의 과거 잔액과 한두 달만 맞춰 보면 복원이 맞는지 확인할 수 있습니다.</p>
    <details><summary>복원 방식과 검증</summary>${restoreFactsHtml(H)}
      ${R.checks.length ? `<div class="scroll"><table class="tbl num"><thead><tr><th>검증 (${ymFull(R.checks.at(-1).fromMonth)} 시점)</th><th>거꾸로 계산</th><th>실제 스냅샷</th><th>차이</th></tr></thead><tbody>${R.checks.at(-1).rows.slice(0, 12).map((x) => `<tr><td>${esc(x.name)}</td><td class="nowrap">${won(x.restored)}</td><td class="nowrap">${x.absent ? '<span class="muted">없음</span>' : won(x.actual)}</td><td class="nowrap ${Math.abs(x.diff) >= 1 ? 'warn' : ''}">${sMan(x.diff)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${R.unmatched.length ? `<div class="scroll"><table class="tbl num"><thead><tr><th>복원에서 뺀 결제수단</th><th>구분</th><th>건수</th><th>들어온 돈</th><th>나간 돈</th></tr></thead><tbody>${R.unmatched.slice(0, 15).map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.kind)}</td><td>${nf.format(u.rows)}</td><td class="nowrap">${man(u.in)}</td><td class="nowrap">${man(u.out)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    </details>
  </section>`;
}
