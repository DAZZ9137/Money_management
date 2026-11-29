// 셀프자산관리 UI — 1단계: PIN 잠금, 엑셀 불러오기, 기기 저장(암호화), 백업, 홈·소비·거래·데이터 화면

const APP_VERSION = '0.3.0';
const LOGO = `<svg class="logo" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="112" fill="#1f4d3a"/><rect x="104" y="292" width="72" height="120" rx="20" fill="#f6f5f2" opacity=".55"/><rect x="220" y="220" width="72" height="192" rx="20" fill="#f6f5f2" opacity=".8"/><rect x="336" y="140" width="72" height="272" rx="20" fill="#f6f5f2"/><circle cx="372" cy="92" r="30" fill="#f2c14e"/></svg>`;
const AUTO_LOCK_MS = 5 * 60 * 1000;
const PBKDF2_ITER = 210000;

// ───────── 유틸 ─────────
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('ko-KR');
const won = (n) => `${nf.format(Math.round(n || 0))}원`;
const man = (n) => {
  const v = (n || 0) / 10000;
  if (Math.abs(v) >= 10000) return `${(v / 10000).toFixed(2).replace(/\.?0+$/, '')}억`;
  return `${nf.format(Math.round(v * 10) / 10)}만`;
};
const pct = (n) => `${(n || 0).toFixed(1)}%`;
const monthLabel = (m) => (m ? `${m.slice(0, 4)}년 ${+m.slice(5, 7)}월` : '전체 기간');
const today = () => new Date().toISOString().slice(0, 10);
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function b64big(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); }

function toast(msg, kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  const box = $('#toasts');
  while (box.children.length >= 2) box.firstChild.remove();
  box.append(el);
  setTimeout(() => el.remove(), 3800);
}

// ───────── 저장소 (IndexedDB + AES-GCM) ─────────
const DB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('jasan-app', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async get(k) { const db = await this.open(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  async set(k, v) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); },
  async del(k) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); },
};

async function deriveKey(pin, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: PBKDF2_ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encryptJson(key, salt, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj))));
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: PBKDF2_ITER, salt: b64(salt), iv: b64(iv), data: b64big(data) };
}
async function decryptJson(key, vault) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(vault.iv) }, key, unb64(vault.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

// ───────── 상태 ─────────
const S = {
  profile: null, // { owner, createdAt } — 암호화 안 함(잠금 화면 표시용)
  key: null, salt: null,
  store: null, // { meta, transactions, flags, imports }
  view: 'home',
  ui: { month: null, spendMonth: null, cat: null, txMonth: '', txType: '', txQuery: '', txLimit: 200 },
  pendingImport: null,
  failCount: 0, lockedUntil: 0, hiddenAt: 0,
  users: [], uid: null, lockMode: 'unlock',
};

const emptyStore = (owner) => ({ meta: { schema: 1, owner, createdAt: new Date().toISOString(), savedAt: null, saveCount: 0, appVersion: APP_VERSION }, transactions: [], flags: {}, imports: [] });

async function persist() {
  S.store.meta.savedAt = new Date().toISOString();
  S.store.meta.saveCount = (S.store.meta.saveCount || 0) + 1;
  S.store.meta.appVersion = APP_VERSION;
  await DB.set(kV(), await encryptJson(S.key, S.salt, S.store));
  await Sync.afterLocalSave();
}

// ───────── 드라이브 동기화 ─────────
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
const Sync = {
  state: 'off', msg: '', remote: null,
  connected: () => !!S.profile?.drive?.fileId,
  viewOnly: () => !!S.profile?.viewOnly,
  async saveProfile() { await DB.set(kP(), S.profile); },
  set(state, msg = '') { this.state = state; this.msg = msg; const el = $('#sync-line'); if (el) el.outerHTML = syncLine(); bindSyncLine(); },
  async envelope() {
    return { app: 'jasan-app', kind: 'drive', owner: S.store.meta.owner, savedAt: S.store.meta.savedAt, vault: await encryptJson(S.key, S.salt, S.store) };
  },
  fail(e) {
    if (e.code === 'auth') this.set('login', '구글 로그인이 필요합니다');
    else if (e.code === 'notfound') this.set('error', '드라이브 파일이 없거나 휴지통에 있습니다. 연결을 해제하고 다시 연결하세요');
    else this.set('error', e.message || '동기화 실패');
  },
  async afterLocalSave() {
    if (!this.connected() || this.viewOnly()) return;
    S.profile.drive.dirty = true;
    await this.saveProfile();
    if (!Drive.hasToken()) return this.set('pending', '드라이브에 아직 저장되지 않았습니다');
    await this.push();
  },
  async push({ force = false } = {}) {
    const d = S.profile.drive;
    try {
      this.set('busy', '드라이브에 저장 중…');
      const m = await Drive.meta(d.fileId);
      if (m.trashed) { const e = new Error(); e.code = 'notfound'; throw e; }
      if (!force && d.lastRemoteTime && m.modifiedTime !== d.lastRemoteTime) {
        this.remote = { doc: await Drive.download(d.fileId), modifiedTime: m.modifiedTime };
        return this.set('conflict', '다른 기기에서 드라이브 내용이 바뀌었습니다');
      }
      const r = await Drive.update(d.fileId, await this.envelope());
      Object.assign(d, { lastRemoteTime: r.modifiedTime, dirty: false, lastSync: new Date().toISOString() });
      await this.saveProfile();
      this.remote = null;
      this.set('ok');
    } catch (e) { this.fail(e); }
  },
  async pull() {
    const d = S.profile.drive;
    try {
      this.set('busy', '드라이브 확인 중…');
      const m = await Drive.meta(d.fileId);
      if (m.trashed) { const e = new Error(); e.code = 'notfound'; throw e; }
      if (m.modifiedTime === d.lastRemoteTime) {
        if (d.dirty && !this.viewOnly()) return this.push();
        d.lastSync = new Date().toISOString(); await this.saveProfile();
        return this.set('ok');
      }
      const doc = await Drive.download(d.fileId);
      if (d.dirty && !this.viewOnly()) { this.remote = { doc, modifiedTime: m.modifiedTime }; return this.set('conflict', '이 기기와 드라이브 모두 바뀌었습니다'); }
      await this.adopt(doc, m.modifiedTime);
    } catch (e) { this.fail(e); }
  },
  /** 드라이브 내용을 이 기기에 적용. 암호화 기준(PIN)이 다르면 PIN을 물어본다. */
  async adopt(doc, modifiedTime, pin) {
    if (!doc?.vault) throw new Error('드라이브 파일 형식이 올바르지 않습니다.');
    const salt = unb64(doc.vault.salt);
    let key = S.key;
    if (b64(salt) !== b64(S.salt)) {
      if (!pin) { this.remote = { doc, modifiedTime }; this.set('needpin', '드라이브 파일의 PIN을 입력하세요'); if (S.view === 'data') renderApp(); return false; }
      key = await deriveKey(pin, salt);
    }
    const data = await decryptJson(key, doc.vault);
    data.meta.owner = S.store.meta.owner;
    S.store = data; S.key = key; S.salt = salt;
    await DB.set(kV(), await encryptJson(S.key, S.salt, S.store));
    Object.assign(S.profile.drive, { lastRemoteTime: modifiedTime, dirty: false, lastSync: new Date().toISOString() });
    await this.saveProfile();
    this.remote = null;
    this.state = 'ok'; this.msg = '';
    renderApp();
    toast(`드라이브의 최신 내용(${fmtTime(doc.savedAt)} 저장)을 불러왔습니다.`, 'ok');
    return true;
  },
  async connect() {
    this.set('busy', '드라이브 연결 중…');
    const email = await Drive.email();
    const other = await otherUserWithEmail(email);
    if (other) throw new Error(`${email} 계정은 이 기기의 ${other} 사용자가 이미 쓰고 있습니다. ${S.store.meta.owner}의 구글 계정으로 다시 연결하세요.`);
    const name = `${S.store.meta.owner}.json`;
    const f = await Drive.findFile(name);
    S.profile.drive = { fileName: name, email, fileId: f?.id || null, lastRemoteTime: null, dirty: false, lastSync: null };
    Drive.hint = email;
    if (!f) {
      const folderId = await Drive.ensureFolder();
      const r = await Drive.create(folderId, name, await this.envelope());
      Object.assign(S.profile.drive, { fileId: r.id, lastRemoteTime: r.modifiedTime, lastSync: new Date().toISOString() });
      await this.saveProfile();
      this.state = 'ok'; renderApp();
      return toast(`드라이브 '${DRIVE_FOLDER}/${name}'에 저장했습니다.`, 'ok');
    }
    await this.saveProfile();
    const doc = await Drive.download(f.id);
    if (!S.store.transactions.length) return this.adopt(doc, f.modifiedTime);
    this.remote = { doc, modifiedTime: f.modifiedTime };
    this.state = 'choose'; this.msg = '드라이브에 이미 데이터가 있습니다. 어느 쪽을 쓸지 고르세요'; renderApp();
  },
  async overwriteRemote() { await this.push({ force: true }); renderApp(); },
  async disconnect() { S.profile.drive = null; await this.saveProfile(); Drive.dropToken(); this.state = 'off'; this.remote = null; renderApp(); },
  async onUnlock() {
    if (!this.connected()) { this.state = 'off'; return; }
    Drive.restoreToken();
    Drive.loadGis().catch(() => {});
    if (Drive.hasToken()) await this.pull();
    else this.set('login', S.profile.drive.dirty ? '드라이브에 아직 저장되지 않았습니다' : '드라이브 최신 내용을 확인하려면 로그인하세요');
  },
};

/** 버튼 클릭 안에서: 필요하면 구글 로그인 후 작업 실행 */
async function withDrive(fn, { consent = false } = {}) {
  try {
    if (!Drive.hasToken() || consent) {
      await Drive.requestToken({ consent, choose: !Sync.connected() });
      const want = S.profile?.drive?.email;
      if (want) {
        const got = await Drive.email();
        if (got !== want) { Drive.dropToken(); throw new Error(`${got} 계정으로 로그인했습니다. ${S.store.meta.owner}의 계정(${want})으로 다시 로그인하세요.`); }
      }
    }
    await fn();
  } catch (e) { Sync.fail(e); toast(e.message || '동기화 실패', 'error'); }
}

async function otherUserWithEmail(email) {
  for (const u of S.users) {
    if (u.id === S.uid) continue;
    const p = await DB.get(kP(u.id));
    if (p?.drive?.email && p.drive.email === email) return u.owner;
  }
  return null;
}

function syncLine() {
  if (!Sync.connected() && Sync.state === 'off') return '<div id="sync-line" class="sync off small">드라이브 연결 안 됨</div>';
  const d = S.profile?.drive || {};
  const label = { ok: `드라이브 동기화됨 · ${fmtTime(d.lastSync)}`, busy: Sync.msg, pending: '드라이브 저장 대기', login: '드라이브 로그인 필요', conflict: '드라이브와 내용이 다름', choose: '드라이브 데이터 선택 필요', needpin: '드라이브 PIN 확인 필요', error: '드라이브 오류' }[Sync.state] || '드라이브';
  const btn = { pending: '지금 저장', login: '로그인', conflict: '확인', choose: '확인', needpin: '확인', error: '다시 시도', ok: '동기화' }[Sync.state];
  return `<div id="sync-line" class="sync ${Sync.state} small" title="${esc(Sync.msg)}"><span class="dot"></span><span>${esc(label)}</span>${btn ? `<button class="link" id="sync-btn">${btn}</button>` : ''}</div>`;
}
function bindSyncLine() {
  const b = $('#sync-btn');
  if (!b) return;
  b.onclick = () => {
    if (['conflict', 'choose', 'needpin'].includes(Sync.state) || !Sync.connected()) { S.view = 'data'; return renderApp(); }
    withDrive(() => (S.profile.drive.dirty && !Sync.viewOnly() ? Sync.push() : Sync.pull()));
  };
}

// ───────── 사용자 (한 브라우저에 여러 명: users, profile:<id>, vault:<id>) ─────────
function kV(id = S.uid) { return `vault:${id}`; }
function kP(id = S.uid) { return `profile:${id}`; }
async function saveUsers() { await DB.set('users', S.users); try { localStorage.setItem('sa-last-user', S.uid || ''); } catch {} }
async function loadUsers() {
  const users = (await DB.get('users')) || [];
  // v0.2.2 이전(한 브라우저 한 명) 데이터를 첫 사용자로 옮긴다
  const lp = await DB.get('profile'), lv = await DB.get('vault');
  if (lp && lv && !users.some((u) => u.owner === lp.owner)) {
    const id = 'u' + Date.now().toString(36);
    users.push({ id, owner: lp.owner, createdAt: lp.createdAt || new Date().toISOString() });
    await DB.set(kP(id), lp); await DB.set(kV(id), lv); await DB.set('users', users);
    try { const t = sessionStorage.getItem('sa-drive-token'); if (t) sessionStorage.setItem(`sa-drive-token:${id}`, t); } catch {}
  }
  if (lp || lv) { await DB.del('profile'); await DB.del('vault'); }
  S.users = users;
}

function lock() {
  S.key = null; S.store = null; S.profile = null; S.pendingImport = null;
  Drive.forget(); Sync.state = 'off'; Sync.remote = null; S.lockMode = 'unlock';
  renderLock();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) S.hiddenAt = Date.now();
  else if (S.store && S.hiddenAt && Date.now() - S.hiddenAt > AUTO_LOCK_MS) { lock(); toast('5분 넘게 자리를 비워 잠갔습니다.'); }
});

// ───────── 잠금 화면 ─────────
function renderLock() {
  document.body.classList.add('locked');
  const adding = !S.users.length || S.lockMode === 'add';
  let last = ''; try { last = localStorage.getItem('sa-last-user') || ''; } catch {}
  if (!S.users.some((u) => u.id === S.uid)) S.uid = S.users.some((u) => u.id === last) ? last : S.users[0]?.id || null;
  const cur = S.users.find((u) => u.id === S.uid);
  const taken = S.users.map((u) => u.owner);
  const names = ['DAZZ', 'LaLa'].filter((n) => !taken.includes(n));
  $('#root').innerHTML = `
  <div class="lock">
    <div class="lock-card">
      <div class="brand">${LOGO} 셀프자산관리</div>
      ${adding ? `
        <h1>${S.users.length ? '사용자 추가' : '처음 설정'}</h1>
        <p class="muted">사용자마다 데이터가 따로 저장되고, 각자의 PIN으로 암호화됩니다. PIN을 잊으면 백업 파일이나 구글드라이브 없이는 복구할 수 없습니다.</p>
        <form id="setup">
          <label>사용자<select name="owner">${names.map((n) => `<option>${n}</option>`).join('')}<option value="__custom">직접 입력</option></select></label>
          <label class="custom ${names.length ? 'hidden' : ''}">이름<input name="custom" maxlength="10" autocomplete="off"></label>
          <label>PIN (숫자 4~8자리)<input name="pin" type="password" inputmode="numeric" pattern="\\d{4,8}" required autocomplete="new-password"></label>
          <label>PIN 확인<input name="pin2" type="password" inputmode="numeric" pattern="\\d{4,8}" required autocomplete="new-password"></label>
          <div class="row"><button class="primary" type="submit">시작하기</button>${S.users.length ? '<button type="button" class="ghost" id="add-cancel">취소</button>' : ''}</div>
        </form>` : `
        <div class="users">${S.users.map((u) => `<button type="button" class="user-chip ${u.id === S.uid ? 'on' : ''}" data-id="${u.id}">${esc(u.owner)}</button>`).join('')}<button type="button" class="user-chip add" id="add-user">+ 사용자 추가</button></div>
        <h1>${esc(cur.owner)}님의 자산관리</h1>
        <form id="unlock">
          <label>PIN<input name="pin" type="password" inputmode="numeric" required autocomplete="current-password"></label>
          <button class="primary" type="submit">열기</button>
        </form>
        <button class="link danger" id="reset-user">PIN을 잊었어요 (${esc(cur.owner)} 데이터만 이 기기에서 삭제)</button>`}
      <p class="ver">v${APP_VERSION} · 데이터는 이 기기와 본인 구글드라이브에만 저장됩니다</p>
    </div>
  </div>`;
  if (adding) {
    const f = $('#setup');
    if (!names.length) f.owner.value = '__custom';
    f.owner.onchange = () => $('.custom', f).classList.toggle('hidden', f.owner.value !== '__custom');
    if ($('#add-cancel')) $('#add-cancel').onclick = () => { S.lockMode = 'unlock'; renderLock(); };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const owner = f.owner.value === '__custom' ? f.custom.value.trim() : f.owner.value;
      if (!owner) return toast('이름을 입력하세요.', 'error');
      if (taken.includes(owner)) return toast('이미 있는 사용자 이름입니다.', 'error');
      if (!/^\d{4,8}$/.test(f.pin.value)) return toast('PIN은 숫자 4~8자리입니다.', 'error');
      if (f.pin.value !== f.pin2.value) return toast('PIN이 서로 다릅니다.', 'error');
      const id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      S.users.push({ id, owner, createdAt: new Date().toISOString() });
      S.uid = id; await saveUsers();
      S.salt = crypto.getRandomValues(new Uint8Array(16));
      S.key = await deriveKey(f.pin.value, S.salt);
      S.profile = { owner, createdAt: new Date().toISOString() };
      S.store = emptyStore(owner);
      Drive.useUser(id, null);
      await DB.set(kP(), S.profile);
      await persist();
      S.lockMode = 'unlock'; S.view = 'data';
      renderApp();
      toast(`${owner} 사용자를 만들었습니다. 엑셀을 불러오거나 백업·드라이브에서 가져오세요.`, 'ok');
    };
  } else {
    $('.users').onclick = (e) => {
      const b = e.target.closest('.user-chip');
      if (!b) return;
      if (b.id === 'add-user') { S.lockMode = 'add'; return renderLock(); }
      S.uid = b.dataset.id; S.failCount = 0; renderLock();
    };
    const f = $('#unlock');
    f.pin.focus();
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (Date.now() < S.lockedUntil) return toast(`잠시 후 다시 시도하세요 (${Math.ceil((S.lockedUntil - Date.now()) / 1000)}초).`, 'error');
      const vault = await DB.get(kV());
      try {
        const salt = unb64(vault.salt);
        const key = await deriveKey(f.pin.value, salt);
        S.store = await decryptJson(key, vault);
        S.key = key; S.salt = salt; S.failCount = 0;
        S.profile = (await DB.get(kP())) || { owner: cur.owner, createdAt: cur.createdAt };
        Drive.useUser(S.uid, S.profile.drive?.email || null);
        await saveUsers();
        S.ui = { ...S.ui, month: null, spendMonth: null, cat: null, txMonth: '', txQuery: '', txType: '' };
        renderApp();
        Sync.onUnlock();
      } catch {
        S.failCount++;
        if (S.failCount >= 5) { S.lockedUntil = Date.now() + 30000; S.failCount = 0; toast('5회 틀려 30초간 잠깁니다.', 'error'); }
        else toast(`PIN이 맞지 않습니다 (${S.failCount}/5).`, 'error');
        f.pin.value = ''; f.pin.focus();
      }
    };
    $('#reset-user').onclick = async () => {
      if (!confirm(`${cur.owner}의 데이터를 이 기기에서 지웁니다. 다른 사용자 데이터와 구글드라이브 파일은 그대로입니다. 계속할까요?`)) return;
      await removeCurrentUser();
    };
  }
}
async function removeCurrentUser() {
  const id = S.uid;
  await DB.del(kV(id)); await DB.del(kP(id));
  try { sessionStorage.removeItem(`sa-drive-token:${id}`); } catch {}
  S.users = S.users.filter((u) => u.id !== id);
  S.uid = S.users[0]?.id || null;
  await saveUsers();
  lock();
}

// ───────── 차트 (SVG) ─────────
function niceStep(max) {
  const raw = max / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) || p * 10;
}
function barChart({ labels, series, height = 240, onClick }) {
  const narrow = window.innerWidth < 860;
  const W = narrow ? 400 : 760, H = narrow ? Math.round(height * 0.8) : height, L = narrow ? 44 : 56, R = 8, T = 16, B = 34;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const step = niceStep(max), top = Math.ceil(max / step) * step;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const gw = (W - L - R) / labels.length, bw = Math.min(26, (gw * 0.7) / series.length);
  let g = '';
  for (let v = 0; v <= top + 1e-6; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" class="tick" text-anchor="end">${man(v)}</text>`;
  labels.forEach((lab, i) => {
    const cx = L + gw * i + gw / 2;
    series.forEach((s, j) => {
      const x = cx - (bw * series.length) / 2 + j * bw;
      const v = s.values[i] || 0;
      g += `<rect x="${x + 1}" y="${y(v)}" width="${bw - 2}" height="${Math.max(0, y(0) - y(v))}" rx="3" fill="${s.color}" data-i="${i}" class="${onClick ? 'clickable' : ''}"><title>${esc(lab)} ${esc(s.name)} ${won(v)}</title></rect>`;
    });
    g += `<text x="${cx}" y="${H - 12}" class="tick" text-anchor="middle">${esc(lab)}</text>`;
  });
  const legend = series.length > 1 ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return `${legend}<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${g}</svg>`;
}
function hbars(items, { active, total } = {}) {
  const max = Math.max(1, ...items.map((i) => i.amount));
  const sum = total ?? items.reduce((s, i) => s + i.amount, 0);
  return `<div class="hbars">${items.map((it) => `
    <button class="hbar ${active === it.name ? 'active' : ''}" data-name="${esc(it.name)}">
      <span class="hb-name">${esc(it.name)}</span>
      <span class="hb-track"><span class="hb-fill" style="width:${(it.amount / max) * 100}%"></span></span>
      <span class="hb-val">${won(it.amount)}</span>
      <span class="hb-pct">${sum ? pct((it.amount / sum) * 100) : ''}</span>
    </button>`).join('')}</div>`;
}

// ───────── 앱 셸 ─────────
const NAV = [['home', '홈'], ['spend', '소비'], ['tx', '거래'], ['data', '데이터·설정']];
function renderApp() {
  document.body.classList.remove('locked');
  if (!S.store.transactions.length) S.view = 'data';
  const months = [...new Set(S.store.transactions.map((t) => t.month))].sort();
  if (!S.ui.month || !months.includes(S.ui.month)) S.ui.month = months.at(-1) || null;
  if (S.ui.spendMonth && !months.includes(S.ui.spendMonth)) S.ui.spendMonth = months.at(-1) || '';
  if (S.ui.spendMonth === null) S.ui.spendMonth = months.at(-1) || '';
  $('#root').innerHTML = `
  <div class="shell">
    <aside class="side">
      <div class="brand">${LOGO} 셀프자산관리</div>
      <div class="who">${esc(S.store.meta.owner)}</div>
      <nav>${NAV.map(([k, l]) => `<button data-view="${k}" class="${S.view === k ? 'on' : ''}">${l}</button>`).join('')}</nav>
      <div class="side-foot">
        ${window.innerWidth >= 860 ? syncLine() : ''}
        ${Sync.viewOnly() ? '<div class="small muted">조회 전용 기기</div>' : ''}
        <div class="row tight"><button id="switch-btn" class="ghost">사용자 전환</button><button id="lock-btn" class="ghost">잠그기</button></div>
        <div class="muted small">마지막 저장 ${S.store.meta.savedAt ? new Date(S.store.meta.savedAt).toLocaleString('ko-KR') : '-'}</div>
      </div>
    </aside>
    <main id="main"></main>
  </div>`;
  $('.side nav').onclick = (e) => { const b = e.target.closest('[data-view]'); if (b) { S.view = b.dataset.view; renderApp(); } };
  $('#lock-btn').onclick = lock;
  $('#switch-btn').onclick = lock;
  bindSyncLine();
  const main = $('#main');
  ({ home: viewHome, spend: viewSpend, tx: viewTx, data: viewData })[S.view](main, months);
  if (window.innerWidth < 860) { main.insertAdjacentHTML('afterbegin', `<div class="mobile-sync">${syncLine()}</div>`); bindSyncLine(); }
}

function monthSelect(id, months, value, { all = false } = {}) {
  return `<select id="${id}">${all ? `<option value="" ${!value ? 'selected' : ''}>전체 기간</option>` : ''}${[...months].reverse().map((m) => `<option value="${m}" ${m === value ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select>`;
}
function delta(cur, prev, { goodUp = true, isPct = false } = {}) {
  if (prev == null) return '';
  const d = cur - prev;
  if (Math.abs(d) < 0.5) return '<span class="delta">전월과 같음</span>';
  const good = goodUp ? d > 0 : d < 0;
  return `<span class="delta ${good ? 'good' : 'bad'}">전월 대비 ${d > 0 ? '▲' : '▼'} ${isPct ? `${Math.abs(d).toFixed(1)}%p` : won(Math.abs(d))}</span>`;
}

// ───────── 홈 ─────────
function viewHome(main, months) {
  const flow = monthlyCashflow(S.store.transactions, S.store.flags);
  const i = flow.findIndex((r) => r.month === S.ui.month);
  const cur = flow[i], prev = flow[i - 1];
  const inc = incomeByCategory(S.store.transactions, S.ui.month, S.store.flags);
  const nonIncome = cur.nonIncome;
  main.innerHTML = `
  <header class="page-head"><h1>홈</h1>${monthSelect('m-home', months, S.ui.month)}</header>
  <section class="kpis">
    <div class="kpi"><div class="k-label">수입</div><div class="k-val">${won(cur.income)}</div>${delta(cur.income, prev?.income)}</div>
    <div class="kpi"><div class="k-label">지출</div><div class="k-val">${won(cur.expense)}</div>${delta(cur.expense, prev?.expense, { goodUp: false })}</div>
    <div class="kpi"><div class="k-label">저축 (수입 − 지출)</div><div class="k-val ${cur.saving < 0 ? 'neg' : ''}">${won(cur.saving)}</div>${delta(cur.saving, prev?.saving)}</div>
    <div class="kpi"><div class="k-label">저축률</div><div class="k-val ${cur.savingRate < 10 ? 'warn' : ''}">${pct(cur.savingRate)}</div>${delta(cur.savingRate, prev?.savingRate, { isPct: true })}</div>
  </section>
  ${nonIncome ? `<p class="note">이번 달 '소득 아님'으로 표시한 입금 ${won(nonIncome)}은 수입에서 뺐습니다.</p>` : ''}
  <section class="card">
    <h2>월별 수입·지출</h2>
    ${barChart({ labels: flow.map((r) => `${+r.month.slice(5)}월`), series: [{ name: '수입', values: flow.map((r) => r.income), color: 'var(--c-income)' }, { name: '지출', values: flow.map((r) => r.expense), color: 'var(--c-expense)' }] })}
  </section>
  <div class="grid2">
    <section class="card">
      <h2>월별 현금흐름</h2>
      <div class="scroll"><table class="tbl num"><thead><tr><th>월</th><th>수입</th><th>지출</th><th>저축</th><th>저축률</th></tr></thead>
      <tbody>${[...flow].reverse().map((r) => `<tr class="${r.month === S.ui.month ? 'sel' : ''}"><td class="nowrap">${r.month.replace('-', '.')}</td><td>${won(r.income)}</td><td>${won(r.expense)}</td><td class="${r.saving < 0 ? 'neg' : ''}">${won(r.saving)}</td><td class="${r.savingRate < 10 ? 'warn' : ''}">${pct(r.savingRate)}</td></tr>`).join('')}</tbody></table></div>
    </section>
    <section class="card">
      <h2>${monthLabel(S.ui.month)} 수입 구성</h2>
      ${inc.length ? hbars(inc) : '<p class="muted">수입 내역이 없습니다.</p>'}
      <h2 class="mt">${monthLabel(S.ui.month)} 지출 상위 분류</h2>
      ${hbars(spendingByCategory(S.store.transactions, S.ui.month).slice(0, 5))}
      <button class="link" id="go-spend">소비 화면에서 자세히 보기 →</button>
    </section>
  </div>`;
  $('#m-home').onchange = (e) => { S.ui.month = e.target.value; renderApp(); };
  $('#go-spend').onclick = () => { S.view = 'spend'; S.ui.spendMonth = S.ui.month; S.ui.cat = null; renderApp(); };
}

// ───────── 소비 ─────────
function viewSpend(main, months) {
  const txs = S.store.transactions;
  const m = S.ui.spendMonth || '';
  const cats = spendingByCategory(txs, m);
  if (!S.ui.cat || !cats.some((c) => c.name === S.ui.cat)) S.ui.cat = cats[0]?.name || null;
  const cat = S.ui.cat;
  const total = cats.reduce((s, c) => s + c.amount, 0);
  const subs = cat ? spendingBySub(txs, m, cat) : [];
  const trend = cat ? categoryTrend(txs, cat, months) : [];
  const avg = trend.length ? trend.reduce((s, r) => s + r.amount, 0) / trend.length : 0;
  const merchants = cat ? topMerchants(txs, m, cat, 12) : [];
  main.innerHTML = `
  <header class="page-head"><h1>소비</h1>${monthSelect('m-spend', months, m, { all: true })}</header>
  <p class="muted">${monthLabel(m)} 지출 합계 <b>${won(total)}</b>${m ? '' : ` · 월평균 ${won(total / Math.max(1, months.length))}`}. 분류를 누르면 오른쪽에 세부 내역이 나옵니다.</p>
  <div class="grid2 wide-right">
    <section class="card"><h2>분류별 지출</h2>${hbars(cats, { active: cat, total })}</section>
    <section class="card">
      ${cat ? `
      <h2>${esc(cat)} · 월별 추이 <span class="muted small">월평균 ${won(avg)}</span></h2>
      ${barChart({ labels: trend.map((r) => `${+r.month.slice(5)}월`), series: [{ name: cat, values: trend.map((r) => r.amount), color: 'var(--c-accent)' }], height: 200 })}
      <h2 class="mt">${esc(cat)} · 소분류</h2>${hbars(subs)}
      <h2 class="mt">${esc(cat)} · 가맹점·내용 상위</h2>
      <table class="tbl"><thead><tr><th>내용</th><th class="r">횟수</th><th class="r">금액</th></tr></thead>
      <tbody>${merchants.map((x) => `<tr><td>${esc(x.name)}</td><td class="r">${x.count}</td><td class="r">${won(x.amount)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">지출 내역이 없습니다.</p>'}
    </section>
  </div>`;
  $('#m-spend').onchange = (e) => { S.ui.spendMonth = e.target.value; renderApp(); };
  main.querySelector('.hbars').onclick = (e) => { const b = e.target.closest('.hbar'); if (b) { S.ui.cat = b.dataset.name; renderApp(); } };
}

// ───────── 거래 ─────────
function viewTx(main, months) {
  const { txMonth, txType, txQuery } = S.ui;
  const q = txQuery.trim().toLowerCase();
  const list = S.store.transactions.filter((t) => (!txMonth || t.month === txMonth)
    && (!txType || (txType === '이체' ? isTransfer(t.type) : t.type === txType))
    && (!q || [t.asset, t.category, t.subcategory, t.description, t.memo].join(' ').toLowerCase().includes(q))).slice().reverse();
  const shown = list.slice(0, S.ui.txLimit);
  const sum = list.reduce((s, t) => s + t.amount, 0);
  main.innerHTML = `
  <header class="page-head"><h1>거래</h1>
    <div class="filters">
      ${monthSelect('f-month', months, txMonth, { all: true })}
      <select id="f-type"><option value="">모든 유형</option>${['수입', '지출', '이체'].map((x) => `<option ${x === txType ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <input id="f-q" type="search" placeholder="내용·분류·계좌 검색" value="${esc(txQuery)}">
    </div>
  </header>
  <p class="muted">${nf.format(list.length)}건 · 합계 ${won(sum)}. 수입 중 보증금 반환·대출 실행처럼 소득이 아닌 입금은 <b>소득 아님</b>에 체크하면 수입·저축률 계산에서 빠집니다.</p>
  <section class="card flush">
    <table class="tbl tx"><thead><tr><th>날짜</th><th>계좌</th><th>분류</th><th>내용</th><th class="r">금액</th><th>유형</th><th>소득 아님</th></tr></thead>
    <tbody>${shown.map((t) => `<tr>
      <td class="nowrap">${t.date.slice(0, 10)}</td><td>${esc(t.asset)}</td>
      <td>${esc(t.category)}<span class="muted"> / ${esc(t.subcategory)}</span></td><td>${esc(t.description)}</td>
      <td class="r nowrap ${t.type === '수입' ? 'inc' : t.type === '지출' ? 'exp' : 'trf'}">${won(t.amount)}</td><td class="nowrap">${esc(t.type)}</td>
      <td class="c">${t.type === '수입' ? `<input type="checkbox" data-id="${t.id}" ${S.store.flags[t.id]?.nonIncome ? 'checked' : ''} ${Sync.viewOnly() ? 'disabled' : ''}>` : ''}</td></tr>`).join('')}</tbody></table>
    ${list.length > shown.length ? `<button class="link more" id="more">더 보기 (${nf.format(list.length - shown.length)}건 남음)</button>` : ''}
  </section>`;
  $('#f-month').onchange = (e) => { S.ui.txMonth = e.target.value; S.ui.txLimit = 200; renderApp(); };
  $('#f-type').onchange = (e) => { S.ui.txType = e.target.value; S.ui.txLimit = 200; renderApp(); };
  let tm;
  $('#f-q').oninput = (e) => { clearTimeout(tm); tm = setTimeout(() => { S.ui.txQuery = e.target.value; S.ui.txLimit = 200; renderApp(); const f = $('#f-q'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 250); };
  if ($('#more')) $('#more').onclick = () => { S.ui.txLimit += 500; renderApp(); };
  main.querySelector('tbody').onchange = async (e) => {
    const id = e.target.dataset.id;
    if (!id) return;
    if (e.target.checked) S.store.flags[id] = { ...(S.store.flags[id] || {}), nonIncome: true };
    else if (S.store.flags[id]) { delete S.store.flags[id].nonIncome; if (!Object.keys(S.store.flags[id]).length) delete S.store.flags[id]; }
    await persist();
    toast(e.target.checked ? '소득 아님으로 표시했습니다.' : '표시를 해제했습니다.', 'ok');
  };
}

// ───────── 데이터·설정 ─────────
async function parseFiles(fileList) {
  const out = [];
  for (const file of fileList) {
    try {
      const { rows, sheetName } = await readXlsxRows(await file.arrayBuffer());
      const r = parseTransactions(rows, file.name);
      out.push({ name: file.name, lastModified: file.lastModified, sheetName, ok: r.ok, error: r.error, skipped: r.skipped || 0, transactions: r.transactions });
    } catch (err) {
      out.push({ name: file.name, ok: false, error: err.message || '읽기 실패', transactions: [] });
    }
  }
  return out;
}

function driveCard() {
  const d = S.profile?.drive;
  const cid = Drive.clientId();
  const r = Sync.remote?.doc;
  let body;
  if (!cid) {
    body = `<p class="muted">구글 클라우드에서 만든 OAuth 클라이언트 ID가 필요합니다. 관리자가 한 번만 설정하면 됩니다.</p>
      <form id="cid-form" class="inline-form"><label>OAuth 클라이언트 ID<input name="cid" placeholder="xxxx.apps.googleusercontent.com" required></label><button>저장</button></form>`;
  } else if (!d?.fileId) {
    body = `<p class="muted">PC에서 저장한 내용을 폰에서 볼 수 있게 구글드라이브의 <b>${DRIVE_FOLDER}/${esc(S.store.meta.owner)}.json</b> 파일에 보관합니다. 파일은 PIN으로 암호화되어 구글도 내용을 볼 수 없습니다.</p>
      <div class="row"><button class="primary" id="drv-connect">구글드라이브 연결</button></div>`;
  } else {
    body = `<ul class="facts">
        <li>파일: <b>${esc(d.fileName)}</b> <span class="muted">(처음 만든 위치: ${DRIVE_FOLDER} 폴더 · 드라이브 안에서 옮겨도 됩니다)</span></li>
        <li>상태: <b>${esc({ ok: '동기화됨', busy: Sync.msg, pending: '저장 대기', login: '로그인 필요', conflict: '내용이 다름', choose: '데이터 선택 필요', needpin: 'PIN 확인 필요', error: Sync.msg }[Sync.state] || '-')}</b> · 마지막 동기화 ${fmtTime(d.lastSync)}</li>
      </ul>
      ${['conflict', 'choose'].includes(Sync.state) && r ? `<div class="choose">
        <p>${esc(Sync.msg)}. 어느 쪽 내용을 남길까요?</p>
        <div class="row">
          <button class="primary" id="drv-take">드라이브 내용 쓰기 (${fmtTime(r.savedAt)} 저장)</button>
          ${Sync.viewOnly() ? '' : `<button id="drv-keep">이 기기 내용으로 드라이브 덮어쓰기 (${fmtTime(S.store.meta.savedAt)} 저장)</button>`}
        </div></div>` : ''}
      ${Sync.state === 'needpin' ? `<form id="drv-pin" class="inline-form"><label>드라이브 파일을 저장한 기기의 PIN<input name="pin" type="password" inputmode="numeric" required autocomplete="off"></label><button class="primary">확인</button></form>
        <p class="muted small">확인되면 이 기기의 PIN도 같은 PIN으로 바뀝니다.</p>` : ''}
      <div class="row"><button id="drv-sync">지금 동기화</button><button class="ghost" id="drv-off">연결 해제</button></div>`;
  }
  return `<section class="card" id="drive-card">
    <h2>구글드라이브 동기화</h2>${body}
    <label class="check"><input type="checkbox" id="view-only" ${Sync.viewOnly() ? 'checked' : ''}> 이 기기는 조회 전용 (폰 권장: 불러오기·수정 없이 드라이브 내용만 봅니다)</label>
  </section>`;
}
function bindDriveCard() {
  if (Drive.clientId()) Drive.loadGis().catch(() => {});
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  const cf = $('#cid-form');
  if (cf) cf.onsubmit = (e) => { e.preventDefault(); Drive.setClientId(e.target.cid.value); toast('클라이언트 ID를 저장했습니다.', 'ok'); renderApp(); };
  on('#drv-connect', () => withDrive(() => Sync.connect()));
  on('#drv-sync', () => withDrive(() => (S.profile.drive.dirty && !Sync.viewOnly() ? Sync.push() : Sync.pull())));
  on('#drv-off', async () => { if (confirm('드라이브 연결을 해제합니다. 드라이브의 파일은 지우지 않습니다. 계속할까요?')) await Sync.disconnect(); });
  on('#drv-take', () => withDrive(async () => { await Sync.adopt(Sync.remote.doc, Sync.remote.modifiedTime); }));
  on('#drv-keep', () => withDrive(() => Sync.overwriteRemote()));
  const pf = $('#drv-pin');
  if (pf) pf.onsubmit = async (e) => {
    e.preventDefault();
    try { await Sync.adopt(Sync.remote.doc, Sync.remote.modifiedTime, e.target.pin.value); toast('이 기기의 PIN이 드라이브 파일의 PIN과 같아졌습니다.', 'ok'); }
    catch { toast('PIN이 맞지 않습니다.', 'error'); }
  };
  const vo = $('#view-only');
  vo.onchange = async () => { S.profile.viewOnly = vo.checked; await DB.set(kP(), S.profile); renderApp(); };
}

function viewData(main) {
  const st = S.store;
  const dc = dataCheck(st.transactions);
  const p = S.pendingImport;
  main.innerHTML = `
  <header class="page-head"><h1>데이터·설정</h1></header>
  ${driveCard()}
  <section class="card ${Sync.viewOnly() ? 'hidden' : ''}">
    <h2>편한가계부 엑셀 불러오기</h2>
    <label class="drop" id="drop">
      <input type="file" id="file" accept=".xlsx" multiple hidden>
      <b>엑셀 파일을 끌어다 놓거나 눌러서 선택</b>
      <span class="muted">여러 개를 한 번에 올릴 수 있습니다. 같은 달을 다시 올리면 그 달 내역을 새 파일로 교체합니다. 파일은 이 기기 안에서만 읽고 따로 보관하지 않습니다.</span>
    </label>
    ${p ? `
    <div class="preview">
      <h3>불러오기 미리보기</h3>
      <table class="tbl"><thead><tr><th>파일</th><th>시트</th><th class="r">거래</th><th>결과</th></tr></thead><tbody>
      ${p.files.map((f) => `<tr><td>${esc(f.name)}</td><td>${esc(f.sheetName || '-')}</td><td class="r">${f.ok ? nf.format(f.transactions.length) : '-'}</td><td class="${f.ok ? '' : 'neg'}">${f.ok ? '읽음' : esc(f.error)}</td></tr>`).join('')}
      </tbody></table>
      ${p.plan ? `<ul class="plan">
        <li>대상 월: ${p.plan.months.map(monthLabel).join(', ') || '없음'}</li>
        <li>새로 추가되는 월: ${p.plan.newMonths.length ? p.plan.newMonths.map(monthLabel).join(', ') : '없음'}</li>
        <li>기존 내역을 교체하는 월: ${p.plan.replacedMonths.length ? p.plan.replacedMonths.map(monthLabel).join(', ') : '없음'}</li>
        <li>저장될 거래 ${nf.format(p.plan.incomingCount)}건 (같은 내용 중복 ${p.plan.duplicatesRemoved}건 제외) → 전체 ${nf.format(p.plan.merged.length)}건</li>
        ${p.plan.conflicts.map((c) => `<li class="warn">${monthLabel(c.month)}이(가) 여러 파일에 있습니다. 나중에 수정된 <b>${esc(c.used)}</b>를 쓰고 <b>${esc(c.dropped)}</b>는 제외합니다.</li>`).join('')}
      </ul>
      <div class="row"><button class="primary" id="imp-ok" ${p.plan.incomingCount ? '' : 'disabled'}>저장</button><button class="ghost" id="imp-cancel">취소</button></div>` : ''}
    </div>` : ''}
  </section>
  <div class="grid2">
    <section class="card">
      <h2>데이터 점검</h2>
      <ul class="facts">
        <li>보관 중인 거래 <b>${nf.format(st.transactions.length)}건</b> · ${dc.months.length ? `${monthLabel(dc.months[0])} ~ ${monthLabel(dc.months.at(-1))}` : '없음'}</li>
        <li>빠진 달 ${dc.gaps.length ? `<b class="warn">${dc.gaps.join(', ')}</b>` : '없음'}</li>
        <li>미분류 지출 ${dc.unclassified.length ? `<b class="warn">${dc.unclassified.length}건 (${won(dc.unclassified.reduce((s, t) => s + t.amount, 0))})</b>` : '없음'}</li>
        <li>소득 아님 표시 ${Object.values(st.flags).filter((f) => f.nonIncome).length}건</li>
        <li>계좌 ${dc.accounts.length}개 (2단계에서 계좌 유형·소유자·기준 잔액을 지정합니다)</li>
      </ul>
      ${dc.unclassified.length ? `<details><summary>미분류 지출 보기</summary><table class="tbl"><tbody>${dc.unclassified.map((t) => `<tr><td class="nowrap">${t.date.slice(0, 10)}</td><td>${esc(t.description)}</td><td class="r">${won(t.amount)}</td></tr>`).join('')}</tbody></table></details>` : ''}
      <h2 class="mt">불러오기 기록</h2>
      ${st.imports.length ? `<table class="tbl"><thead><tr><th>일시</th><th>파일</th><th>월</th><th class="r">거래</th></tr></thead><tbody>${[...st.imports].reverse().slice(0, 20).map((r) => `<tr><td class="nowrap">${new Date(r.at).toLocaleString('ko-KR')}</td><td title="${esc(r.files.join('\n'))}">${esc(r.files.length > 1 ? `${r.files[0]} 외 ${r.files.length - 1}개` : r.files[0] || '')}</td><td class="nowrap">${esc(r.months.length > 1 ? `${r.months[0]} ~ ${r.months.at(-1)}` : r.months[0] || '')}</td><td class="r">${r.count}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">아직 없습니다.</p>'}
    </section>
    <section class="card">
      <h2>백업</h2>
      <p class="muted">백업 파일은 지금 PIN으로 암호화됩니다. 복원할 때 백업한 시점의 PIN이 필요합니다.</p>
      <div class="row"><button id="bk-out">백업 파일 내려받기</button><label class="btn">백업 파일로 복원<input type="file" id="bk-in" accept=".json" hidden></label></div>
      <form id="bk-pin" class="hidden inline-form"><label>백업 파일의 PIN<input name="pin" type="password" inputmode="numeric" required></label><button class="primary">복원</button></form>
      <h2 class="mt">PIN 변경</h2>
      <form id="pin-change" class="inline-form">
        <label>새 PIN<input name="pin" type="password" inputmode="numeric" pattern="\\d{4,8}" required autocomplete="new-password"></label>
        <label>새 PIN 확인<input name="pin2" type="password" inputmode="numeric" pattern="\\d{4,8}" required autocomplete="new-password"></label>
        <button>변경</button>
      </form>
      <h2 class="mt">초기화</h2>
      <div class="row"><button class="danger" id="wipe-tx">거래 내역만 모두 지우기</button><button class="danger" id="wipe-all">이 기기에서 ${esc(st.meta.owner)} 데이터 삭제</button></div>
      <p class="muted small">앱 버전 ${APP_VERSION} · 사용자 ${esc(st.meta.owner)} · 저장 ${st.meta.saveCount}회</p>
    </section>
  </div>`;

  bindDriveCard();
  const handle = async (files) => {
    if (!files.length) return;
    const parsed = await parseFiles([...files]);
    const okFiles = parsed.filter((f) => f.ok);
    S.pendingImport = { files: parsed, plan: okFiles.length ? planImport(st.transactions, okFiles) : null };
    renderApp();
  };
  $('#file').onchange = (e) => handle(e.target.files);
  const drop = $('#drop');
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files); };
  if (p?.plan) {
    $('#imp-ok').onclick = async () => {
      st.transactions = p.plan.merged;
      st.imports.push({ at: new Date().toISOString(), files: p.files.filter((f) => f.ok).map((f) => f.name), months: p.plan.months, count: p.plan.incomingCount });
      await persist();
      S.pendingImport = null; S.ui.month = null; S.ui.spendMonth = null;
      toast(`${p.plan.months.length}개월 ${nf.format(p.plan.incomingCount)}건을 저장했습니다.`, 'ok');
      S.view = 'home'; renderApp();
    };
    $('#imp-cancel').onclick = () => { S.pendingImport = null; renderApp(); };
  }
  $('#bk-out').onclick = async () => {
    const vault = await encryptJson(S.key, S.salt, st);
    const blob = new Blob([JSON.stringify({ app: 'jasan-app', kind: 'backup', owner: st.meta.owner, exportedAt: new Date().toISOString(), vault })], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `셀프자산관리_백업_${st.meta.owner}_${today()}.json` });
    a.click(); URL.revokeObjectURL(a.href);
  };
  let pendingBackup = null;
  $('#bk-in').onchange = async (e) => {
    try {
      const j = JSON.parse(await e.target.files[0].text());
      if (j.app !== 'jasan-app' || !j.vault) throw new Error();
      pendingBackup = j; $('#bk-pin').classList.remove('hidden'); $('#bk-pin').pin.focus();
      toast(`${j.owner}님의 백업 (${new Date(j.exportedAt).toLocaleString('ko-KR')})입니다. 그 시점의 PIN을 입력하세요.`);
    } catch { toast('셀프자산관리 백업 파일이 아닙니다.', 'error'); }
  };
  $('#bk-pin').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const data = await decryptJson(await deriveKey(e.target.pin.value, unb64(pendingBackup.vault.salt)), pendingBackup.vault);
      if (!confirm(`현재 데이터(거래 ${st.transactions.length}건)를 백업 내용(거래 ${data.transactions.length}건)으로 바꿉니다. 계속할까요?`)) return;
      data.meta.owner = st.meta.owner;
      S.store = data; await persist();
      toast('백업에서 복원했습니다.', 'ok'); renderApp();
    } catch { toast('PIN이 맞지 않거나 파일이 손상되었습니다.', 'error'); }
  };
  $('#pin-change').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    if (!/^\d{4,8}$/.test(f.pin.value)) return toast('PIN은 숫자 4~8자리입니다.', 'error');
    if (f.pin.value !== f.pin2.value) return toast('PIN이 서로 다릅니다.', 'error');
    S.salt = crypto.getRandomValues(new Uint8Array(16));
    S.key = await deriveKey(f.pin.value, S.salt);
    await persist(); f.reset();
    toast('PIN을 바꿨습니다. 이전 백업 파일은 이전 PIN으로 복원해야 합니다.', 'ok');
  };
  $('#wipe-tx').onclick = async () => {
    if (!confirm('거래 내역과 소득 아님 표시, 불러오기 기록을 모두 지웁니다. 계속할까요?')) return;
    st.transactions = []; st.flags = {}; st.imports = []; await persist(); renderApp();
  };
  $('#wipe-all').onclick = async () => {
    if (!confirm(`이 기기에서 ${st.meta.owner}의 데이터와 PIN 설정을 지웁니다. 다른 사용자와 구글드라이브 파일은 그대로입니다. 계속할까요?`)) return;
    await removeCurrentUser();
  };
}

let lastNarrow = window.innerWidth < 860;
window.addEventListener('resize', () => { const n = window.innerWidth < 860; if (n !== lastNarrow && S.store) { lastNarrow = n; renderApp(); } });

// ───────── 시작 ─────────
(async function start() {
  if (!window.crypto?.subtle || !window.indexedDB || typeof DecompressionStream === 'undefined') {
    $('#root').innerHTML = '<div class="lock"><div class="lock-card"><h1>지원하지 않는 브라우저</h1><p>최신 Chrome, Edge, Safari에서 열어 주세요.</p></div></div>';
    return;
  }
  try { await loadUsers(); } catch { S.users = []; }
  renderLock();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
