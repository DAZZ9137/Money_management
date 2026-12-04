// ───────── 부동산 · 시세 현황판 (피클AI 등에서 받은 시세 JSON을 암호화 저장소에 보관) ─────────
// 공개 저장소에는 동·호수·계약금액을 넣지 않기 위해, 코드에는 데이터가 없고 사용자가 붙여 넣은 JSON만 st.estate.board에 저장한다.
function parseBoardInput(text) {
  const t = String(text || '');
  const i = t.indexOf('"as_of"');
  const s = i >= 0 ? t.lastIndexOf('{', i) : t.indexOf('{');
  if (s < 0) throw new Error('JSON을 찾지 못했습니다. 안내문 마지막 "앱 연동용 요약 JSON"의 { 부터 } 까지를 붙여 넣으세요.');
  let depth = 0, end = -1, inStr = false;
  for (let k = s; k < t.length; k++) {
    const c = t[k];
    if (inStr) { if (c === '\\') k++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) { end = k; break; }
  }
  if (end < 0) throw new Error('JSON이 중간에 끊겨 있습니다. 닫는 } 까지 모두 복사했는지 확인하세요.');
  const js = JSON.parse(t.slice(s, end + 1));
  if (!Array.isArray(js.properties) || !js.properties.length) throw new Error('properties(단지 목록)가 없습니다.');
  return { as_of: js.as_of || {}, properties: js.properties, savedAt: new Date().toISOString() };
}
const bdRange = (r) => (r && r.low != null ? `${man(r.low)} ~ ${man(r.high)}` : '-');
function bdGauge(lbl, r) {
  if (!r || r.high == null) return '';
  const pos = Math.max(0, Math.min(100, ((r.mid - r.low) / ((r.high - r.low) || 1)) * 100));
  return `<div class="bd-g"><div class="row between"><span class="muted small">${lbl}</span><b>${man(r.mid)}</b></div>
    <div class="bd-bar"><i style="left:${pos.toFixed(1)}%"></i></div>
    <div class="row between muted small"><span>하위 ${man(r.low)}</span><span>상위 ${man(r.high)}</span></div></div>`;
}
function bdYears(list) {
  if (!list?.length) return '';
  const mx = Math.max(...list.map((y) => y.avg));
  return `<div class="bd-yrs">${list.map((y) => `<div><div class="bd-col" style="height:${Math.max(8, (y.avg / mx) * 70).toFixed(0)}px"></div>
    <b>${man(y.avg)}</b><span class="muted small">${y.year} · ${y.count}건</span>${y.yoy_pct != null ? `<span class="small ${tone(y.yoy_pct)}">${sPct(y.yoy_pct, 1)}</span>` : '<span class="small">&nbsp;</span>'}</div>`).join('')}</div>`;
}
function bdProp(p) {
  const c = p.my_contract || {}, kb = p.kb_price || {}, lt = p.latest_trade, g = p.gain, L = p.listings || {};
  const own = p.holding?.startsWith('owned');
  const rows = [];
  if (own) {
    rows.push(['내 매수', `${man(c.purchase_price)} · ${c.balance_date || c.contract_date || ''}${c.co_owned ? ' · 공동명의' : ''}`]);
    rows.push(['전세 보증금(받음)', `${man(c.jeonse_deposit)}${c.jeonse_previous ? ` (이전 ${man(c.jeonse_previous)})` : ''}`]);
    if (kb.jeonse?.mid) rows.push(['전세 시세 대비', `${sMan(c.jeonse_deposit - kb.jeonse.mid)} · 시세 기준 전세가율 ${((c.jeonse_deposit / kb.sale.mid) * 100).toFixed(1)}%`]);
  } else {
    rows.push(['내 임차 조건', `보증금 ${man(c.deposit)} / 월 ${man(c.monthly_rent)} · ${c.date || ''}`]);
  }
  if (lt) rows.push(['최근 실거래', `${man(lt.price)} · ${lt.date}${lt.floor ? ` · ${lt.floor}층` : ''}${lt.type ? ` · ${esc(lt.type)}` : ''}`]);
  const op = p.official_price;
  if (op) rows.push(['공시가격', typeof op === 'number' ? man(op) : `${man(op.dong_range[0])} ~ ${man(op.dong_range[1])} (동 범위)`]);
  if (p.estimated_property_tax) rows.push(['추정 보유세', `${won(p.estimated_property_tax)} (추정)`]);
  const kbl = L.kb_counts ? `KB 집계 매매 ${L.kb_counts.sale} · 전세 ${L.kb_counts.jeonse} · 월세 ${L.kb_counts.monthly}` : '';
  const ask = L.asking_mid ? `호가 중간 ${man(L.asking_mid[0])}~${man(L.asking_mid[1])} (최저 ${man(L.asking_low)} · 최고 ${man(L.asking_high)})` : '';
  return `<section class="card bd">
    <div class="muted small">${own ? '보유 · 임대 중' : '거주 · 임차'}</div>
    <h2>${esc(p.name)} ${esc(p.dong)}동 ${esc(p.ho)}호</h2>
    <p class="muted small">${esc(p.type_code || '')} · 전용 ${p.exclusive_m2}㎡ (${p.pyeong}평) · ${esc(p.address || '')}</p>
    <div class="bd-big"><span class="muted small">KB 매매 일반가</span><b>${man(kb.sale?.mid)}</b>
      ${g ? `<span class="${tone(g.vs_kb)}">매수 대비 ${sMan(g.vs_kb)} (${sPct(g.vs_kb_pct, 1)})</span>` : ''}</div>
    ${bdGauge('KB 매매 시세 구간', kb.sale)}${bdGauge('KB 전세 시세 구간', kb.jeonse)}
    <h3 class="mini">연평균 매매가 (실거래)</h3>${bdYears(p.yearly_avg_trade)}
    <h3 class="mini">내 계약 · 시세 · 공시</h3>
    <div class="bd-kv">${rows.map(([k, v]) => `<div><span class="muted">${k}</span><b>${v}</b></div>`).join('')}</div>
    <h3 class="mini">현재 매물</h3><p class="small">${[kbl, ask].filter(Boolean).join('<br>') || '-'}</p>
    ${L.type_111c ? `<p class="small muted">내 타입 실제 매물: 매매 ${L.type_111c.sale.map((x) => man(x.asking)).join(', ') || '없음'} · 전세 ${L.type_111c.jeonse.map((x) => man(x.asking)).join(', ') || '없음'}</p>` : ''}
    <div class="links">${Object.entries(p.links || {}).map(([k, u]) => `<a class="linkbtn" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${({ naver: '네이버 부동산', kb: 'KB부동산', hogangnono: '호갱노노', butree: '부트리' })[k] || esc(k)}</a>`).join('')}</div>
  </section>`;
}
/** 받은 현황판 HTML을 화면 그대로 보여주기 위해, 격리된 iframe(srcdoc)에 넣는다. 높이 전달용 스크립트를 덧붙이고, 앱 밖 프롬프트 링크 버튼은 숨긴다. */
function boardFrameDoc(html) {
  // 높이는 '문서 높이'(창 높이보다 작아지지 않음)가 아니라 body 내용의 실제 높이로 잰다. 문서 높이를 쓰면 창을 키울 때마다 값도 커져 끝없이 늘어난다.
  const add = '<style>.cta{display:none!important}</style><script>(function(){var last=0;function h(){var b=document.body;if(!b)return;var cs=getComputedStyle(b);var v=Math.ceil(b.getBoundingClientRect().height+(parseFloat(cs.marginTop)||0)+(parseFloat(cs.marginBottom)||0));if(Math.abs(v-last)>2){last=v;parent.postMessage({bdH:v},"*")}}addEventListener("load",h);addEventListener("resize",h);document.addEventListener("click",function(){setTimeout(h,60);setTimeout(h,400)});document.addEventListener("toggle",function(){setTimeout(h,60)},true);if(window.ResizeObserver){new ResizeObserver(h).observe(document.body)}else{setInterval(h,1500)}})()<\/script>';
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, add + '</body>') : html + add;
}
if (typeof window !== 'undefined' && !window.__bdMsg) {
  window.__bdMsg = 1;
  addEventListener('message', (e) => { const f = document.getElementById('bd-frame'); if (f && e.source === f.contentWindow && e.data?.bdH) { const v = Math.max(300, Math.min(12000, Math.ceil(e.data.bdH))); if (Math.abs((parseFloat(f.style.height) || 0) - v) > 2) f.style.height = `${v}px`; } });
}
function viewEstateBoard(el) {
  const st = S.store, b = st.estate?.board, ro = Sync.viewOnly(), bh = st.estate?.boardHtml;
  const a = b?.as_of || {};
  const ago = (d) => (d ? Math.max(0, Math.round((Date.now() - Date.parse(d)) / 864e5)) : null);
  const sv = ago(a.survey), kbd = ago(a.kb_price);
  const stale = sv != null && sv > 7;
  const asof = b ? `<section class="card bd-asof ${stale ? 'warn-box' : ''}"><div class="bd-kv">
    <div><span class="muted">조사(매물·호가·실거래 확인)</span><b>${esc(a.survey || '-')}${sv != null ? ` · ${sv === 0 ? '오늘' : `${sv}일 전`}` : ''}</b></div>
    <div><span class="muted">KB 시세 기준일</span><b>${esc(a.kb_price || '-')}${kbd != null ? ` · ${kbd}일 전` : ''}</b></div>
    <div><span class="muted">공시가격 기준일</span><b>${esc(a.official_price || '-')}</b></div>
    <div><span class="muted">이 앱에 반영한 때</span><b>${b.savedAt ? esc(new Date(b.savedAt).toLocaleString('ko-KR')) : '-'}</b></div></div>
    <p class="small ${stale ? 'warn' : 'muted'}">${stale ? `조사한 지 ${sv}일이 지났습니다. 새 시세를 받아 아래에서 다시 반영하세요. ` : ''}자동으로 바뀌지 않고, 새 JSON을 붙여 넣을 때만 갱신됩니다. 실거래는 신고 지연(최대 약 50일)이 있어 최근 거래가 빠져 있을 수 있고, 참고용이며 투자 판단의 근거가 아닙니다.</p></section>` : '';
  const tot = b ? (() => {
    const ownP = b.properties.filter((p) => p.holding?.startsWith('owned'));
    const v = ownP.reduce((s, p) => s + (p.kb_price?.sale?.mid || 0), 0), cost = ownP.reduce((s, p) => s + (p.my_contract?.purchase_price || 0), 0), dep = ownP.reduce((s, p) => s + (p.my_contract?.jeonse_deposit || 0), 0);
    return ownP.length ? `<section class="card"><h2>보유 부동산 요약</h2><div class="bd-kv"><div><span class="muted">KB 일반가 합계</span><b>${man(v)}</b></div><div><span class="muted">매수가 합계</span><b>${man(cost)}</b></div><div><span class="muted">평가 차익</span><b class="${tone(v - cost)}">${sMan(v - cost)}</b></div><div><span class="muted">받은 보증금 합계</span><b>${man(dep)}</b></div><div><span class="muted">보증금 빼고 남는 몫</span><b>${man(v - dep)}</b></div></div></section>` : '';
  })() : '';
  const ctrl = ro ? '' : `<details class="card" ${b || bh ? '' : 'open'}><summary>${bh ? '현황판 새로 올리기' : '현황판 올리기'}</summary>
      <h3 class="mini">① HTML 파일 올리기 (받은 화면 그대로)</h3>
      <input type="file" id="bd-file" accept=".html,.htm,text/html">
      ${bh ? '<div class="row mt-s"><button id="bd-hdel">올린 화면 지우기</button></div>' : ''}
      <h3 class="mini mt">② 시세 JSON 붙여 넣기 (앱 형식으로 정리해 보기)</h3>
      <p class="muted small">받은 안내문 전체를 붙여 넣어도 됩니다. 마지막의 "앱 연동용 요약 JSON" 부분만 찾아 읽습니다. 데이터는 이 앱의 암호화 저장소에만 들어가고 공개 저장소에는 올라가지 않습니다.</p>
      <textarea id="bd-text" rows="6" placeholder='{"as_of": {...}, "properties": [...]}'></textarea>
      <div class="row mt-s"><button class="primary" id="bd-save">반영</button>${b ? '<button id="bd-del">현황판 지우기</button>' : ''}</div></details>`;
  el.innerHTML = `${ctrl}
    ${bh ? `<section class="card flush"><iframe id="bd-frame" title="내 집 시세 현황판" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" style="width:100%;height:900px;border:0;display:block;border-radius:var(--r)"></iframe></section><p class="muted small">받은 현황판 화면 그대로입니다 · 이 앱에 올린 때 ${esc(new Date(bh.savedAt).toLocaleString('ko-KR'))}. 자동으로 바뀌지 않으니 새로 받으면 위의 '현황판 새로 올리기'에서 다시 올려 주세요.</p>` : ''}${bh ? '' : asof}${bh ? '' : tot}${bh ? '' : b ? b.properties.map(bdProp).join('') : '<section class="card"><h2>아직 현황판이 올라와 있지 않습니다</h2><p class="muted">받은 현황판 HTML 파일을 위에서 올리면 그 화면 그대로 보입니다.</p></section>'}`;
  if ($('#bd-frame')) $('#bd-frame').srcdoc = boardFrameDoc(bh.html);
  if ($('#bd-file')) $('#bd-file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const html = await f.text();
    if (!/<html|<body|<!doctype/i.test(html) || html.length > 2e6) return toast('HTML 파일이 아니거나 너무 큽니다.', 'error');
    st.estate ||= { props: [], events: [] }; st.estate.boardHtml = { html, name: f.name, savedAt: new Date().toISOString() };
    await persist(); toast('현황판을 올렸습니다', 'ok'); renderApp();
  };
  if ($('#bd-hdel')) $('#bd-hdel').onclick = async () => { delete st.estate.boardHtml; await persist(); renderApp(); };
  if ($('#bd-save')) $('#bd-save').onclick = async () => {
    try { st.estate ||= { props: [], events: [] }; st.estate.board = parseBoardInput($('#bd-text').value); }
    catch (e) { return toast(`읽지 못했습니다: ${e.message}`, 'error'); }
    await persist(); toast(`현황판 반영 · 단지 ${st.estate.board.properties.length}곳`, 'ok'); renderApp();
  };
  if ($('#bd-del')) $('#bd-del').onclick = async () => { if (!confirm('현황판 데이터를 지울까요?')) return; delete st.estate.board; await persist(); renderApp(); };
}
