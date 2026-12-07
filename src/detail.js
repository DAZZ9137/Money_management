// 옆에서 열리는 상세 창(서랍) + "이 숫자는?" 쉬운 설명.
// 화면에는 요약만 두고, 목록·내역·긴 설명은 data-detail="종류|값" 버튼을 누르면 이 창에 나온다.
//   폰: 아래에서 올라오는 시트 / PC: 오른쪽 패널. 닫기: ✕, 바깥 누르기, ESC.
const DETAIL = {}; // 종류 → (값) => ({ title, html, bind? })

function ensureDrawer() {
  let el = $('#drawer');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'drawer';
  el.className = 'drawer';
  el.innerHTML = '<div class="drawer-bg" data-dclose></div><aside class="drawer-box" role="dialog" aria-modal="true" aria-labelledby="drawer-title"><header><h2 id="drawer-title"></h2><button class="ghost sm" data-dclose aria-label="닫기">✕ 닫기</button></header><div class="drawer-body"></div></aside>';
  document.body.appendChild(el);
  return el;
}
function openDetail(title, html, bind) {
  const el = ensureDrawer();
  $('#drawer-title').textContent = title;
  const body = $('.drawer-body', el);
  body.innerHTML = html;
  body.scrollTop = 0;
  el.classList.add('open');
  document.body.classList.add('drawer-open');
  if (bind) bind(body);
  if (!dockMode()) $('.drawer-box button', el)?.focus();
  refitSoon();
}
function closeDetail() {
  const el = $('#drawer');
  if (el) el.classList.remove('open');
  document.body.classList.remove('drawer-open');
  refitSoon();
}
/** 넓은 화면(1200px 이상)에서는 상세가 팝업이 아니라 화면 오른쪽에 붙어(도킹) 본문과 나란히 보인다 */
function dockMode() { return window.matchMedia('(min-width: 1200px)').matches; }
let fitTimer = 0;
function refitSoon() { clearTimeout(fitTimer); fitTimer = setTimeout(() => fitCharts(), 280); }

/** 그래프 글씨를 화면 크기와 상관없이 같은 크기(약 11.5px)로 맞추고, 겹치는 가로축 눈금은 숨긴다 */
function fitCharts(root = document) {
  root.querySelectorAll('svg.chart').forEach((svg) => {
    const vb = svg.viewBox?.baseVal, w = svg.clientWidth;
    if (!vb || !vb.width || !w) return;
    const k = vb.width / w;
    svg.style.setProperty('--tk', `${(11.5 * k).toFixed(2)}px`);
    let end = -Infinity;
    svg.querySelectorAll('text.tick[text-anchor=middle]').forEach((t) => {
      t.removeAttribute('visibility');
      const b = t.getBBox();
      if (b.x < end + 6 * k) t.setAttribute('visibility', 'hidden'); else end = b.x + b.width;
    });
  });
  root.querySelectorAll('svg.donut-svg').forEach((svg) => {
    const c = svg.querySelector('.d-center'), sub = svg.querySelector('.d-sub');
    if (!c) return;
    c.style.fontSize = ''; const bw = c.getBBox().width;
    if (bw > 96) c.style.fontSize = `${(17 * 96 / bw).toFixed(1)}px`;
    if (sub) { sub.style.fontSize = ''; const sw = sub.getBBox().width; if (sw > 96) sub.style.fontSize = `${(11 * 96 / sw).toFixed(1)}px`; }
  });
}
window.addEventListener('resize', () => refitSoon());
function showDetail(spec) {
  const [k, ...rest] = String(spec).split('|');
  const f = DETAIL[k];
  if (!f) return;
  const d = f(rest.join('|'));
  if (d) openDetail(d.title, d.html, d.bind);
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-dclose]')) return closeDetail();
  const b = e.target.closest('[data-detail]');
  if (b) { e.preventDefault(); showDetail(b.dataset.detail); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeDetail();
  else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-detail][role=button]')) { e.preventDefault(); showDetail(e.target.dataset.detail); }
});

/** "ⓘ 이 숫자는?" 같은 작은 설명 버튼 */
const whyBtn = (key, label = '이 숫자는?') => `<button type="button" class="why" data-detail="why|${key}">ⓘ ${label}</button>`;
/** 눌러서 상세 창을 여는 일반 버튼(링크 모양) */
const moreBtn = (spec, label) => `<button type="button" class="link more" data-detail="${esc(spec)}">${label} →</button>`;
/** 표의 행·카드 전체를 눌러 상세를 여는 속성 */
const dAttr = (spec) => `data-detail="${esc(spec)}" tabindex="0" role="button"`;

// ───────── 쉬운 말 설명 ─────────
const WHY = {
  basis: () => ({
    title: '이 화면의 숫자는 어떻게 만들어지나요?',
    html: `<div class="why-body">
      <h3>한 줄 요약</h3>
      <p>이 앱은 <b>가계부(편한가계부·뱅크샐러드 내역)</b>의 거래를 시간 순으로 쌓아서 <b>고른 기간 동안 얼마가 들어오고 나가고, 자산이 얼마나 늘었는지</b>를 보여 줍니다.</p>
      <h3>용어</h3>
      <dl>
        <dt>실제값 (스냅샷)</dt><dd>뱅크샐러드에서 내보낸 날에 찍힌 <b>실제 잔액</b>입니다. 내보낸 달에만 있습니다.</dd>
        <dt>추정값</dt><dd>실제값이 없는 과거 달을 <b>가계부 내역으로 거꾸로 계산</b>한 값입니다. 은행·현금은 내역을 되감아 구하고, 주식은 넣은 돈(원금), 부동산은 산 값을 씁니다. 실제 시세와 다를 수 있습니다.</dd>
        <dt>원가 기준</dt><dd>주식·부동산을 시세가 아니라 <b>넣은 돈·산 값</b>으로 센 것입니다. 과거 시세를 알 수 없어서 쓰는 방식입니다.</dd>
        <dt>기간</dt><dd>화면 위쪽 기간 막대에서 고릅니다. 기본은 가계부 시작부터 지난달까지입니다.</dd>
      </dl>
      <h3>화면을 읽는 순서</h3>
      <ol><li>맨 위 숫자 카드 = 기간 전체의 결과</li><li>그 아래 그래프 = 기간 안의 흐름</li><li>맨 아래·옆 창 = 상세 내역과 목록</li></ol>
      <p class="muted small">숫자가 이상하면 설정 → 데이터 → '데이터 점검'에서 빠진 내역이 없는지 먼저 확인하세요.</p></div>`,
  }),
  estimate: () => ({
    title: '추정값이란?',
    html: `<div class="why-body"><p>뱅크샐러드 잔액은 <b>내보낸 날의 값 하나</b>뿐입니다. 그래서 과거 달의 잔액은 가계부 거래를 <b>거꾸로 되감아</b> 계산합니다.</p>
      <ul><li>은행·현금성·예적금: 현재 잔액에서 이후 입출금을 빼서 계산 (비교적 정확)</li><li>주식·연금: 그때의 시세를 몰라 <b>넣은 원금</b>으로 표시 (시세 등락 미반영)</li><li>부동산: 산 값 또는 낸 보증금 기준</li></ul>
      <p>두 시점의 실제 스냅샷이 있으면 그 사이를 계산해 맞는지 <b>검증</b>합니다. 검증 오차가 크면 중간에 빠진 내역이 있다는 뜻입니다.</p>${typeof restoreFactsHtml === 'function' && S.store.snapshots.length ? '<h3>지금 데이터의 복원 상세</h3>' + (() => { try { return restoreFactsHtml(assetHistory()); } catch { return '<p class="muted">복원 정보를 만들 수 없습니다.</p>'; } })() : ''}</div>`,
  }),
  snapshot: () => ({
    title: '스냅샷(실제값)이란?',
    html: '<div class="why-body"><p>뱅크샐러드에서 파일을 내보낸 <b>그 날의 계좌·종목·대출 상태 사진</b>입니다. 매달 한 번 넣으면 달마다 실제값이 쌓입니다.</p><p>내보낸 날과 기준 달이 2달 이상 다르면 내보낸 달로 바로잡아 보여 줍니다.</p></div>',
  }),
  calc: () => ({
    title: '총자산·총부채·순자산은 어떻게 계산하나요?',
    html: `<div class="why-body">
      <h3>한 줄 요약</h3><p><b>순자산 = 총자산 − 총부채</b>. 부동산은 공동명의여도 지분과 관계없이 <b>100%</b>로 넣고, 지분은 참고로만 표시합니다. 표의 네 칸은 부동산을 넣고 빼는 경우의 결과입니다.</p>
      <dl>
        <dt>총자산</dt><dd>뱅크샐러드 자산(현금·저축·투자·연금·보험·부동산·차량 등)을 모두 더한 값입니다. 부동산은 뱅샐에 적은 시세입니다.</dd>
        <dt>총부채</dt><dd><b>대출·카드 등 금융부채</b> + <b>받은 보증금</b>(부동산 탭에 입력한, 세입자에게 돌려줄 돈)입니다. 받은 보증금은 뱅샐에 없지만 갚아야 할 돈이라 부채로 더합니다.</dd>
        <dt>보유 부동산 제외</dt><dd>보유한 집의 시세와 그 집에서 받은 보증금을 함께 뺍니다.</dd>
        <dt>거주 부동산 제외</dt><dd>우리가 사는 집에 낸 전세보증금과 전세대출을 함께 뺍니다.</dd>
        <dt>보기 범위</dt><dd>홈의 '보기 범위'는 아래 <b>구성 그래프·추이</b>에만 적용됩니다.</dd>
      </dl>
      <p class="muted small">숫자가 이상하면 뱅샐 자산 목록과 '데이터 점검'에서 빠지거나 겹친 항목이 없는지 확인하세요.</p></div>`,
  }),
  negs: () => {
    let R; try { R = assetHistory().restore; } catch { R = null; }
    const L = (R && R.negatives) || [];
    if (!L.length) return { title: '계산상 잔액이 마이너스인 계좌', html: '<div class="why-body"><p>해당하는 계좌가 없습니다.</p></div>' };
    const rows = L.map((n) => `<tr><td>${esc(n.name)}</td><td class="r nowrap">${won(n.now)}</td><td class="r nowrap neg">${won(n.min)}</td><td class="nowrap">${n.month ? ymFull(n.month) : '-'}</td></tr>`).join('');
    return {
      title: `계산상 잔액이 마이너스인 계좌 ${L.length}개`,
      html: `<div class="why-body"><p>가계부로 과거를 거꾸로 계산하다 잔액이 <b>마이너스</b>가 된 계좌입니다. 실제 통장은 마이너스가 될 수 없으니, 이런 계좌에는 <b>가계부에 빠진 입금</b>이 있습니다. 이 계좌의 과거 잔액과 이 계좌가 들어간 과거 합계는 실제보다 낮게 나옵니다.</p>
      <div class="scroll"><table class="tbl num"><thead><tr><th>계좌</th><th class="r">현재(실제)</th><th class="r">가장 낮은 계산값</th><th>그 달</th></tr></thead><tbody>${rows}</tbody></table></div>
      <h3>빠진 입금의 흔한 원인</h3>
      <ul><li>가계부를 쓰기 전부터 있던 돈(2023년 시작 때 잔액)</li><li>내 계좌끼리 옮긴 돈이 출금 쪽에만 적힌 경우</li><li>이자·환급·페이 충전처럼 가계부에 안 적힌 입금</li></ul>
      <p class="muted small">해당 달의 가계부 입금 내역을 확인하고 빠진 것을 넣으면 계산값이 맞아집니다. 매달 뱅샐 파일을 넣으면 실제 잔액이 쌓여 이런 계산 구간이 줄어듭니다.</p></div>`,
    };
  },
  invperiod: () => ({
    title: '기간 투자손익은 어떻게 계산하나요?',
    html: '<div class="why-body"><p><b>기간 투자손익 = 기간 끝 투자자산 − 기간 시작 투자자산 − 그 사이 순입금</b></p><p>돈을 더 넣어서 늘어난 부분(순입금)을 빼고, <b>투자로 번 돈·잃은 돈만</b> 남깁니다. 증권사 거래내역 PDF가 있는 범위에서만 계산합니다. 자료가 없는 구간은 0이 아니라 <b>미확보</b>로 둡니다.</p><p><b>실현손익</b>은 실제로 팔아서 확정된 손익이고, 평가손익은 아직 갖고 있는 종목의 현재 손익입니다.</p></div>',
  }),
};
DETAIL.why = (key) => (WHY[key] ? WHY[key]() : null);

/** 설명 버튼을 한 줄 안내와 함께 */
const basisNote = (text) => `<p class="muted small basis">${text} ${whyBtn('basis', '기준 설명')}</p>`;
