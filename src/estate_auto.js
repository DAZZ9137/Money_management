// ───────── 부동산 · 실거래 시세 (GitHub Actions가 국토부 Open API로 모은 data/estate.json) ─────────
// 공개 파일에는 단지명·면적·거래 내역과 임의 id만 있고, 보유 지분·매입가·대출 같은 개인 정보는 없습니다.
function estateUrls() {
  const h = location.hostname, seg = location.pathname.split('/').filter(Boolean)[0];
  const out = [];
  if (h.endsWith('github.io') && seg) out.push(`https://raw.githubusercontent.com/${h.split('.')[0]}/${seg}/main/data/estate.json`);
  out.push(new URL('./data/estate.json', location.href).href);
  return out;
}
async function loadEstateAuto(force = false) {
  const E = (S.estateAuto ||= { status: 'idle' });
  if (!force && (E.status === 'loading' || (E.status === 'ok' && Date.now() - E.at < 10 * 60e3))) return;
  E.status = 'loading';
  for (const u of estateUrls()) {
    try {
      const res = await fetch(`${u}?t=${Math.floor(Date.now() / 300e3)}`, { cache: 'no-store' });
      if (!res.ok) continue;
      const js = await res.json();
      if (!js?.items) continue;
      E.data = js; E.status = 'ok'; E.at = Date.now(); return;
    } catch (e) { E.err = e.message; }
  }
  E.status = 'error';
}
function viewEstateAuto(el) {
  const E = (S.estateAuto ||= { status: 'idle' });
  const props = estateProps().filter((p) => !['매도 완료', '거주 종료'].includes(p.role));
  const ready = props.filter((p) => p.lawd && p.aptName && p.areaM2);
  const watch = JSON.stringify(ready.map((p) => ({ id: p.id, lawd: p.lawd, apt: p.aptName, area: p.areaM2, tol: 1 })));
  const days = (d) => (d ? Math.max(0, Math.round((Date.now() - Date.parse(d)) / 864e5)) : null);
  const card = (p) => {
    const it = E.data?.items?.[p.id];
    if (!p.lawd || !p.aptName || !p.areaM2) return `<section class="card"><h2>${esc(p.name)}</h2><p class="muted small">'보유 현황 → 정보 입력·수정'에 시군구 코드·실거래 단지명·전용면적을 넣으면 이 단지의 실거래가를 자동으로 받아옵니다.</p></section>`;
    if (!it || (!it.lastTrade && !it.lastJeonse && !it.updated)) return `<section class="card"><h2>${esc(p.name)}</h2><p class="muted small">아직 수집된 값이 없습니다. 아래 '자동 수집 설정'의 관심 단지 JSON을 저장소 시크릿에 넣은 뒤 다음 수집(매일 06:30)을 기다리거나 Actions에서 직접 실행하세요.${it?.error ? ` 오류: ${esc(it.error)}` : ''}</p></section>`;
    const age = days(it.updated), stale = age != null && age > 3;
    const lt = it.lastTrade, ben = lt && p.buyPrice ? lt.price - p.buyPrice - (p.buyCost || 0) : null;
    const rows = (it.trades || []).slice(0, 8).map((t) => `<tr><td>${esc(t.date)}</td><td class="num">${t.floor || '-'}층</td><td class="num">${man(t.price)}원</td></tr>`).join('');
    const rr = (it.rents || []).slice(0, 6).map((t) => `<tr><td>${esc(t.date)}</td><td class="num">${t.floor || '-'}층</td><td class="num">${man(t.deposit)}원${t.rent ? ` / 월 ${man(t.rent)}원` : ' (전세)'}</td></tr>`).join('');
    return `<section class="card"><div class="row between"><h2>${esc(p.name)}</h2><span class="pill ${stale ? '' : 'on'}">${esc(it.updated || '-')}${age != null ? ` · ${age === 0 ? '오늘' : `${age}일 전`}` : ''}</span></div>
      <div class="kpis"><div class="kpi"><div class="k-label">최근 매매</div><div class="k-val">${lt ? `${man(lt.price)}원` : '-'}</div><span class="delta">${lt ? esc(lt.date) : '최근 24개월 거래 없음'}</span></div>
      <div class="kpi"><div class="k-label">최근 5건 평균 / 중앙값</div><div class="k-val">${it.avg5 ? man(it.avg5) : '-'}</div><span class="delta">${it.median5 ? `중앙값 ${man(it.median5)}원` : ''}</span></div>
      <div class="kpi"><div class="k-label">전세 최근 5건 중앙값</div><div class="k-val">${it.jeonseMedian5 ? man(it.jeonseMedian5) : '-'}</div><span class="delta">${it.lastJeonse ? `최근 ${esc(it.lastJeonse.date)}` : ''}</span></div>
      <div class="kpi"><div class="k-label">매입가 대비 (세전)</div><div class="k-val">${ben != null ? `${ben >= 0 ? '+' : '−'}${man(Math.abs(ben))}` : '-'}</div><span class="delta">${ben != null ? '최근 매매가 − 매입가 − 부대비용' : '매입가를 입력하면 계산'}</span></div></div>
      ${stale ? `<p class="small warn">수집한 지 ${age}일이 지났습니다. 수집 워크플로가 멈췄는지 Actions 탭을 확인하세요.</p>` : ''}
      ${it.error ? `<p class="small warn">마지막 수집 오류: ${esc(it.error)} (이전 값을 유지 중)</p>` : ''}
      <div class="grid2"><div><h3>매매 (최근순)</h3><table class="tbl small"><tbody>${rows || '<tr><td class="muted">거래 없음</td></tr>'}</tbody></table></div>
      <div><h3>전월세 (최근순)</h3><table class="tbl small"><tbody>${rr || '<tr><td class="muted">거래 없음</td></tr>'}</tbody></table></div></div>
      <p class="muted small">국토교통부 실거래가 신고 기준이며 신고 시차(최대 30일)가 있습니다. 해제된 거래는 제외했습니다.</p></section>`;
  };
  el.innerHTML = `<section class="card"><div class="row between"><h2>실거래 시세 (자동 수집)</h2><button class="btn" id="ea-reload">새로고침</button></div>
    <p class="muted small">국토교통부 실거래가 공개 API를 매일 받아 같은 단지·같은 전용면적의 최근 거래를 보여 줍니다. 직접 올릴 필요가 없습니다.</p>
    ${E.status === 'loading' ? '<p class="muted">불러오는 중…</p>' : E.status === 'error' ? '<p class="warn small">data/estate.json을 읽지 못했습니다. 아직 첫 수집 전이면 아래 설정을 먼저 완료하세요.</p>' : ''}</section>
    ${props.map(card).join('')}
    <details class="card"><summary>자동 수집 설정 (처음 한 번)</summary>
      <ol class="small"><li>공공데이터포털(data.go.kr)에서 '국토교통부 아파트 매매 실거래가 자료'와 '아파트 전월세 실거래가 자료' 활용 신청 후 일반 인증키를 받습니다.</li>
      <li>GitHub 저장소 Settings → Secrets → Actions에 <code>MOLIT_API_KEY</code>(인증키)와 <code>ESTATE_WATCH</code>(아래 JSON)를 등록합니다.</li>
      <li>Actions 탭의 'estate-prices'를 한 번 실행하면 이후 매일 자동 갱신됩니다.</li></ol>
      <textarea id="ea-watch" class="mono" rows="3" readonly>${esc(watch)}</textarea>
      <button class="btn" id="ea-copy">관심 단지 JSON 복사</button>
      <p class="muted small">단지명·면적·id만 담기며 보유 지분과 금액은 포함되지 않습니다. 시군구 코드는 법정동 코드 앞 5자리입니다.</p></details>`;
  if ($('#ea-reload')) $('#ea-reload').onclick = async () => { await loadEstateAuto(true); renderApp(); };
  if ($('#ea-copy')) $('#ea-copy').onclick = () => { navigator.clipboard?.writeText(watch).then(() => toast('복사했습니다'), () => { $('#ea-watch').select(); toast('직접 복사해 주세요'); }); };
  if (E.status === 'idle') loadEstateAuto().then(() => renderApp());
}
