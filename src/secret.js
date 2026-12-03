// 잠금 비밀 입력 — PIN(숫자 4~8자리) 또는 패턴(3×3 점, 4개 이상).
// 어느 쪽이든 결과는 문자열 하나이고, 그 문자열이 암호화 키의 재료가 된다.
//   PIN  → "2580"          패턴 → "P0125" (P + 지나간 점 번호 0~8)
// PIN은 숫자뿐이라 맨 앞이 P면 패턴으로 구분된다.
const MIN_PATTERN = 4;
const lockTypeOf = (secret) => (String(secret).startsWith('P') ? 'pattern' : 'pin');

/** 점을 이어 그리는 패턴판. onDone(secret|null, reason)이 손을 뗄 때 불린다. */
function mountPatternPad(host, onDone) {
  host.innerHTML = `<div class="pat"><svg viewBox="0 0 200 200" class="pat-svg" aria-label="패턴 입력판">
    <polyline class="pat-line" points="" /><line class="pat-tail" x1="0" y1="0" x2="0" y2="0" style="display:none"/>
    ${[...Array(9)].map((_, i) => `<g class="pat-dot" data-i="${i}"><circle class="pat-hit" cx="${30 + (i % 3) * 70}" cy="${30 + Math.floor(i / 3) * 70}" r="30"/><circle class="pat-pt" cx="${30 + (i % 3) * 70}" cy="${30 + Math.floor(i / 3) * 70}" r="8"/></g>`).join('')}
  </svg></div>`;
  const svg = $('.pat-svg', host), line = $('.pat-line', host), tail = $('.pat-tail', host);
  const pos = (i) => [30 + (i % 3) * 70, 30 + Math.floor(i / 3) * 70];
  let path = [], drawing = false, locked = false;
  const paint = () => {
    line.setAttribute('points', path.map((i) => pos(i).join(',')).join(' '));
    host.querySelectorAll('.pat-dot').forEach((g) => g.classList.toggle('on', path.includes(+g.dataset.i)));
  };
  const toLocal = (e) => { const r = svg.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 200, ((e.clientY - r.top) / r.height) * 200]; };
  const nodeAt = ([x, y]) => { for (let i = 0; i < 9; i++) { const [px, py] = pos(i); if ((x - px) ** 2 + (y - py) ** 2 < 26 * 26) return i; } return -1; };
  const add = (i) => {
    if (i < 0 || path.includes(i)) return;
    if (path.length) { // 점을 건너뛰어 이으면 사이 점도 함께 지난 것으로 본다 (0→2 이면 1 포함)
      const a = path.at(-1), [ax, ay] = [a % 3, Math.floor(a / 3)], [bx, by] = [i % 3, Math.floor(i / 3)];
      if ((ax + bx) % 2 === 0 && (ay + by) % 2 === 0) { const mid = ((ay + by) / 2) * 3 + (ax + bx) / 2; if (mid !== a && mid !== i && !path.includes(mid)) path.push(mid); }
    }
    path.push(i); paint();
  };
  const reset = () => { path = []; drawing = false; tail.style.display = 'none'; paint(); host.classList.remove('bad'); };
  svg.addEventListener('pointerdown', (e) => {
    if (locked) return;
    e.preventDefault(); svg.setPointerCapture(e.pointerId);
    reset(); drawing = true; add(nodeAt(toLocal(e)));
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = toLocal(e); add(nodeAt(p));
    if (path.length) { const [x, y] = pos(path.at(-1)); tail.setAttribute('x1', x); tail.setAttribute('y1', y); tail.setAttribute('x2', p[0]); tail.setAttribute('y2', p[1]); tail.style.display = ''; }
  });
  const end = () => {
    if (!drawing) return; drawing = false; tail.style.display = 'none';
    if (path.length < MIN_PATTERN) { host.classList.add('bad'); const n = path.length; setTimeout(reset, 500); return onDone(null, n ? `점을 ${MIN_PATTERN}개 이상 이어 주세요.` : ''); }
    const secret = 'P' + path.join('');
    locked = true; setTimeout(() => { locked = false; reset(); }, 450); // 잠깐 보여준 뒤 지운다
    onDone(secret);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('contextmenu', (e) => e.preventDefault());
  return { reset, flashBad: () => { host.classList.add('bad'); setTimeout(() => host.classList.remove('bad'), 500); } };
}

/**
 * host 안에 PIN/패턴 입력을 그린다.
 *  opts.type        시작 방식 'pin' | 'pattern'
 *  opts.switchable  PIN/패턴 전환 버튼을 보일지
 *  opts.confirm     새로 정할 때: 두 번 입력(PIN은 확인칸, 패턴은 두 번 그림)
 *  opts.onPattern   패턴 한 번 그리면 바로 호출(자동 열기용). confirm이면 두 번 일치했을 때만 불림
 *  opts.label       PIN 입력칸 라벨
 *  opts.autocomplete 'current-password' | 'new-password' | 'off'
 * 반환: { type(), get() → 비밀 문자열 또는 null(오류는 토스트), reset(), focus() }
 */
function mountSecret(host, opts = {}) {
  const o = { type: 'pin', switchable: false, confirm: false, label: 'PIN', autocomplete: 'off', ...opts };
  let type = o.type, pending = null, ready = null, pad = null;
  const render = () => {
    pending = null; ready = null;
    host.innerHTML = `<div class="secret">
      ${o.switchable ? `<div class="seg sm secret-seg"><button type="button" data-t="pin" class="${type === 'pin' ? 'on' : ''}">PIN</button><button type="button" data-t="pattern" class="${type === 'pattern' ? 'on' : ''}">패턴</button></div>` : ''}
      ${type === 'pin' ? `
        <label>${esc(o.label)}${o.confirm ? ' (숫자 4~8자리)' : ''}<input name="pin" type="password" inputmode="numeric" ${o.confirm ? 'pattern="\\d{4,8}"' : ''} required autocomplete="${o.autocomplete}"></label>
        ${o.confirm ? `<label>${esc(o.label)} 확인<input name="pin2" type="password" inputmode="numeric" pattern="\\d{4,8}" required autocomplete="new-password"></label>` : ''}`
        : `<div class="pat-msg muted small">${o.confirm ? `점을 ${MIN_PATTERN}개 이상 이어 패턴을 그리세요` : '패턴을 그리세요'}</div><div class="pat-host"></div>`}
    </div>`;
    if (type === 'pattern') {
      const msg = $('.pat-msg', host);
      pad = mountPatternPad($('.pat-host', host), (secret, why) => {
        if (!secret) { if (why) msg.textContent = why; return; }
        if (!o.confirm) { ready = secret; msg.textContent = '확인 중…'; return o.onPattern?.(secret); }
        if (!pending) { pending = secret; ready = null; msg.classList.remove('ok'); msg.textContent = '같은 패턴을 한 번 더 그려 주세요'; return; }
        if (pending === secret) { ready = secret; msg.textContent = '✓ 패턴이 입력되었습니다 (바꾸려면 다시 그리세요)'; msg.classList.add('ok'); return o.onPattern?.(secret); }
        pending = null; ready = null; msg.classList.remove('ok'); msg.textContent = '두 패턴이 달라요. 처음부터 다시 그려 주세요'; pad.flashBad();
      });
    }
    const seg = $('.secret-seg', host);
    if (seg) seg.onclick = (e) => { const b = e.target.closest('[data-t]'); if (b && b.dataset.t !== type) { type = b.dataset.t; render(); } };
  };
  render();
  return {
    type: () => type,
    reset() { if (type === 'pattern') { pending = null; ready = null; const m = $('.pat-msg', host); if (m) { m.classList.remove('ok'); m.textContent = o.confirm ? `점을 ${MIN_PATTERN}개 이상 이어 패턴을 그리세요` : '패턴을 그리세요'; } } else { host.querySelectorAll('input').forEach((i) => { i.value = ''; }); } },
    focus() { $('input[name=pin]', host)?.focus(); },
    /** 입력한 비밀을 돌려준다. 모자라거나 서로 다르면 토스트를 띄우고 null */
    get() {
      if (type === 'pattern') {
        if (!ready) { toast(o.confirm ? '패턴을 두 번 같게 그려 주세요.' : '패턴을 그려 주세요.', 'error'); return null; }
        return ready;
      }
      const p = $('input[name=pin]', host).value;
      if (o.confirm) {
        if (!/^\d{4,8}$/.test(p)) { toast('PIN은 숫자 4~8자리입니다.', 'error'); return null; }
        if (p !== $('input[name=pin2]', host).value) { toast('PIN이 서로 다릅니다.', 'error'); return null; }
      }
      return p;
    },
  };
}
