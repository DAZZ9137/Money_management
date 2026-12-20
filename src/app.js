// 셀프자산관리 UI — PIN 잠금, 데이터 넣기(편한가계부 백업·엑셀, 뱅크샐러드), 암호화 저장, 드라이브 동기화, 화면

const APP_VERSION = '1.1.5';
const LOGO = `<svg class="logo" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="112" fill="#1f4d3a"/><g transform="translate(256 256) scale(0.928) translate(-262.5 -296.5)"><rect x="104" y="250" width="80" height="96" rx="18" fill="#f6f5f2" opacity=".55"/><rect x="212" y="176" width="80" height="170" rx="18" fill="#f6f5f2" opacity=".8"/><rect x="320" y="96" width="80" height="250" rx="18" fill="#f6f5f2" opacity="1"/><g transform="rotate(-6 256 384)"><rect x="100.0" y="320.0" width="336" height="164" rx="21.3" fill="#c9962e"/><rect x="88.0" y="302.0" width="336" height="164" rx="21.3" fill="#f2c14e"/><rect x="101.0" y="315.0" width="310" height="138" rx="12.8" fill="none" stroke="#1f4d3a" stroke-opacity=".3" stroke-width="6"/><circle cx="256" cy="384" r="50.8" fill="#1f4d3a"/><g fill="none" stroke="#f2c14e" stroke-linecap="round" stroke-linejoin="round"><path stroke-width="8.1" d="M234.2 364.7 L245.1 403.3 L256.0 372.8 L266.9 403.3 L277.8 364.7"/><path stroke-width="5.0" d="M227.3 379.0 H284.7 M227.3 389.0 H284.7"/></g><circle cx="135.0" cy="384" r="12.3" fill="#1f4d3a" fill-opacity=".4"/><circle cx="377.0" cy="384" r="12.3" fill="#1f4d3a" fill-opacity=".4"/></g></g></svg>`;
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

// ───────── 화면 테마 (기기별: 자동·라이트·다크) ─────────
const THEMES = { auto: ['◐', '자동(기기 설정)'], light: ['☀', '라이트'], dark: ['☾', '다크'] };
function getTheme() { try { return localStorage.getItem('sa-theme') || 'auto'; } catch { return 'auto'; } }
function isDark() { const t = getTheme(); return t === 'dark' || (t === 'auto' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches); }
function applyTheme() {
  const t = getTheme();
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', isDark() ? '#151514' : '#1f4d3a');
}
function setTheme(t) { try { localStorage.setItem('sa-theme', t); } catch {} applyTheme(); if (S.store) renderApp(); else renderLock(); }
const nextTheme = () => ({ auto: 'light', light: 'dark', dark: 'auto' })[getTheme()];
const themeBtn = (cls = '') => `<button type="button" class="ghost sm theme-btn ${cls}" id="theme-btn" title="화면 테마: ${THEMES[getTheme()][1]} (누르면 ${THEMES[nextTheme()][1]})" aria-label="화면 테마 바꾸기">${THEMES[getTheme()][0]}</button>`;
function bindThemeBtn() { const b = $('#theme-btn'); if (b) b.onclick = () => { setTheme(nextTheme()); toast(`화면 테마: ${THEMES[getTheme()][1]}`); }; }
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (getTheme() === 'auto') { applyTheme(); if (S.store) renderApp(); } });
applyTheme();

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
  pendingImport: null, pendingVal: null, pendingBs: null,
  failCount: 0, lockedUntil: 0, hiddenAt: 0,
  users: [], uid: null, lockMode: 'unlock',
};

const emptyStore = (owner) => ensureStore({ meta: { schema: 1, owner, createdAt: new Date().toISOString(), savedAt: null, saveCount: 0, appVersion: APP_VERSION }, transactions: [], flags: {}, imports: [] });
/** 예전 버전 데이터에 새 항목(평가액, 설정)을 채운다 */
function ensureStore(st) {
  st.valuations ||= []; st.valuationImports ||= [];
  st.snapshots ||= []; st.bsImports ||= []; st.bsLedger ||= []; st.bsReview ||= {};
  st.bsConfig = { accounts: {}, manual: [], ...(st.bsConfig || {}) };
  st.broker = { rows: [], files: [], stmt: {}, flags: {}, ...(st.broker || {}) };
  st.etf ||= { accts: [], warn: [], at: null, file: null };
  st.settings = { ...DEFAULT_SETTINGS, ...(st.settings || {}) };
  return st;
}

async function persist() {
  S.store.meta.savedAt = new Date().toISOString();
  S.store.meta.saveCount = (S.store.meta.saveCount || 0) + 1;
  S.store.meta.appVersion = APP_VERSION;
  await DB.set(kV(), await encryptJson(S.key, S.salt, S.store));
  await Sync.afterLocalSave();
}

// ───────── 드라이브 동기화 ─────────
// 흐름: ① 자료 넣기(원본 파일 → 이 기기) ② 드라이브에 저장(이 기기 → DAZZ.json, 자동) ③ 불러오기(DAZZ.json → 다른 기기)
const COUNT_LABEL = { tx: '가계부 거래', snaps: '뱅샐 자산 스냅샷', ledger: '뱅샐 내역', props: '부동산', events: '부동산 거래 이력', broker: '증권사 거래', etf: 'ETF쇼핑 거래' };
function storeCounts(st) {
  return { tx: st?.transactions?.length || 0, snaps: st?.snapshots?.length || 0, ledger: st?.bsLedger?.length || 0, props: st?.estate?.props?.length || 0, events: st?.estate?.events?.length || 0, broker: st?.broker?.rows?.length || 0, etf: (st?.etf?.accts || []).reduce((n, a) => n + a.trades.length, 0) };
}
/** 드라이브에 있던 자료가 이 기기에는 없거나 크게 줄어든 항목 */
function lostParts(local, remote) {
  if (!remote) return [];
  return Object.keys(COUNT_LABEL).filter((k) => (remote[k] || 0) > 0 && (local[k] || 0) < remote[k] * 0.8);
}
function countsTable(local, remote) {
  const keys = Object.keys(COUNT_LABEL).filter((k) => (local?.[k] || 0) || (remote?.[k] || 0));
  if (!keys.length) return '';
  return `<table class="tbl num small mt-s"><thead><tr><th>자료</th><th class="r">이 기기</th><th class="r">드라이브</th></tr></thead><tbody>${keys.map((k) => {
    const l = local?.[k] || 0, r = remote ? remote[k] || 0 : null, bad = r != null && r > 0 && l < r * 0.8;
    return `<tr><td>${COUNT_LABEL[k]}</td><td class="r ${bad ? 'neg' : ''}">${nf.format(l)}</td><td class="r">${r == null ? '-' : nf.format(r)}</td></tr>`;
  }).join('')}</tbody></table>`;
}
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
const Sync = {
  state: 'off', msg: '', remote: null,
  connected: () => !!S.profile?.drive?.fileId,
  viewOnly: () => !!S.profile?.viewOnly,
  async saveProfile() { await DB.set(kP(), S.profile); },
  set(state, msg = '') { this.state = state; this.msg = msg; const el = $('#sync-line'); if (el) el.outerHTML = syncLine(); bindSyncLine(); },
  async envelope() {
    return { app: 'jasan-app', kind: 'drive', owner: S.store.meta.owner, savedAt: S.store.meta.savedAt, counts: storeCounts(S.store), vault: await encryptJson(S.key, S.salt, S.store) };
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
    if (['needpin', 'choose', 'conflict'].includes(this.state)) return;  // 드라이브 내용을 아직 받지 않았으면 덮어쓰지 않는다
    if (!Drive.hasToken()) return this.set('pending', '드라이브에 아직 저장되지 않았습니다');
    await this.push();
  },
  async push({ force = false } = {}) {
    const d = S.profile.drive;
    try {
      this.set('busy', '드라이브에 저장 중…');
      const m = await Drive.meta(d.fileId);
      if (m.trashed) { const e = new Error(); e.code = 'notfound'; throw e; }
      if (!force && (!d.lastRemoteTime || m.modifiedTime !== d.lastRemoteTime)) {  // 기준 시각이 없으면(연결만 하고 선택 전) 드라이브를 덮어쓰지 않는다
        this.remote = { doc: await Drive.download(d.fileId), modifiedTime: m.modifiedTime };
        return this.set('conflict', '다른 기기에서 드라이브 내용이 바뀌었습니다');
      }
      const lost = force ? [] : lostParts(storeCounts(S.store), d.remoteCounts);
      if (lost.length) {
        this.remote = { doc: await Drive.download(d.fileId), modifiedTime: m.modifiedTime };
        return this.set('conflict', `이 기기에는 ${lost.map((k) => COUNT_LABEL[k]).join('·')}이(가) 드라이브보다 적습니다. 드라이브를 덮어쓰기 전에 확인하세요`);
      }
      const r = await Drive.update(d.fileId, await this.envelope());
      Object.assign(d, { lastRemoteTime: r.modifiedTime, dirty: false, lastSync: new Date().toISOString(), remoteCounts: storeCounts(S.store) });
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
      if (!pin) { this.remote = { doc, modifiedTime }; this.set('needpin', '드라이브 파일의 PIN을 입력하세요'); S.view = 'data'; (S.ui.sub ||= {}).data = 'drive'; renderApp(); return false; }
      key = await deriveKey(pin, salt);
    }
    const data = ensureStore(await decryptJson(key, doc.vault));
    data.meta.owner = S.store.meta.owner;
    // 이 기기에서 체크한 '뱅샐에서 조정함' 표시는 드라이브 내용을 받아도 지우지 않는다
    data.bsReview = { ...data.bsReview, ...(S.store.bsReview || {}) };
    S.store = data; S.key = key; S.salt = salt;
    if (pin) await setUserLock(lockTypeOf(pin));
    await DB.set(kV(), await encryptJson(S.key, S.salt, S.store));
    Object.assign(S.profile.drive, { lastRemoteTime: modifiedTime, dirty: false, lastSync: new Date().toISOString(), remoteCounts: storeCounts(data) });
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
  /** 드라이브 저장 기록(이전 버전)으로 되돌리기. PIN은 지금 것을 그대로 쓰고, 되돌린 내용을 드라이브에 새로 저장한다. */
  async restoreDoc(doc, pin) {
    if (!doc?.vault) throw new Error('저장본 형식이 올바르지 않습니다.');
    const salt = unb64(doc.vault.salt);
    let key = S.key;
    if (b64(salt) !== b64(S.salt)) {
      if (!pin) { this.remote = { doc, restore: true }; this.set('needpin', '이 저장본을 만들 때의 PIN을 입력하세요'); renderApp(); return false; }
      key = await deriveKey(pin, salt);
    }
    const data = ensureStore(await decryptJson(key, doc.vault));
    const c = storeCounts(data), now = storeCounts(S.store);
    const rows = Object.keys(COUNT_LABEL).filter((k) => c[k] || now[k]).map((k) => `· ${COUNT_LABEL[k]}: 지금 ${nf.format(now[k])} → 저장본 ${nf.format(c[k])}${c[k] < now[k] ? '  (줄어듦)' : ''}`).join('\n');
    if (!confirm(`${fmtTime(doc.savedAt)} 저장본으로 되돌립니다.\n\n${rows || '자료 없음'}\n\n이 저장본 이후에 넣거나 고친 내용은 사라집니다.\n- 가계부·뱅샐처럼 드라이브에 원본 파일이 있는 자료: 되돌린 뒤 '드라이브 새 파일 다시 반영'으로 다시 채울 수 있습니다.\n- 앱에서 직접 입력한 내용(부동산·기타 자산 정보, 일회성 표시 등): 다시 입력해야 합니다.\n\n되돌린 내용은 드라이브에도 새로 저장됩니다. 계속할까요?`)) { this.remote = null; this.state = 'ok'; renderApp(); return false; }
    data.meta.owner = S.store.meta.owner;
    S.store = data;
    S.store.meta.savedAt = new Date().toISOString();
    // 이 기기가 '이미 반영한 원본 파일' 기록을 지워, 저장본 이후의 가계부·뱅샐 원본을 다시 반영할 수 있게 한다
    S.profile.applied = {}; S.ui.afterRestore = doc.savedAt || new Date().toISOString();
    await this.saveProfile();
    await DB.set(kV(), await encryptJson(S.key, S.salt, S.store));
    this.remote = null; this.state = 'ok';
    if (this.connected() && !this.viewOnly()) await this.push({ force: true });
    renderApp();
    toast('저장본으로 되돌렸습니다. 아래 안내대로 그 이후의 원본 자료를 다시 반영하세요.', 'ok');
    return true;
  },
  async overwriteRemote() { await this.push({ force: true }); renderApp(); },
  async disconnect() { S.profile.drive = null; await this.saveProfile(); Drive.dropToken(); this.state = 'off'; this.remote = null; renderApp(); },
  async onUnlock() {
    if (!this.connected()) { this.state = 'off'; return; }
    Drive.restoreToken();
    Drive.loadGis().catch(() => {});
    if (Drive.hasToken()) { await this.pull(); if (autoSources()) checkDriveSources({ quiet: true }); }
    else this.set('login', S.profile.drive.dirty ? '드라이브에 아직 저장되지 않았습니다' : '드라이브 최신 내용을 확인하려면 로그인하세요');
  },
};

/** 버튼 클릭 안에서: 필요하면 구글 로그인 후 작업 실행 */
async function withDrive(fn, { consent = false, read = false } = {}) {
  try {
    if (!Drive.hasToken() || consent || (read && !Drive.canRead())) {
      await Drive.requestToken({ consent, choose: !Sync.connected() && !S.profile?.drive?.email, read });
      if (read && S.profile && !S.profile.driveRead) { S.profile.driveRead = true; await DB.set(kP(), S.profile); }
      const want = S.profile?.drive?.email;
      if (want) {
        const got = await Drive.email();
        if (got !== want) { Drive.dropToken(); throw new Error(`${got} 계정으로 로그인했습니다. ${S.store.meta.owner}의 계정(${want})으로 다시 로그인하세요.`); }
      }
    }
    await fn();
  } catch (e) { if (e.code === 'auth' || !read) Sync.fail(e); toast(e.message || '드라이브 작업 실패', 'error'); }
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
  if (!Sync.connected() && Sync.state === 'off') return '<div id="sync-line" class="sync off small" title="구글드라이브 연결 안 됨"><span class="dot"></span><span class="sync-label">드라이브 미연결</span></div>';
  const d = S.profile?.drive || {};
  const label = { ok: `드라이브 저장됨 ${fmtTime(d.lastSync)}`, busy: Sync.msg, pending: '드라이브 저장 안 됨', login: '구글 로그인 필요', conflict: '드라이브와 내용 다름', choose: '불러올지 선택 필요', needpin: 'PIN 확인 필요', error: '드라이브 오류' }[Sync.state] || '드라이브';
  const btn = { pending: '지금 저장', login: '로그인', conflict: '확인', choose: '확인', needpin: '확인', error: '다시 시도', ok: '새로 확인' }[Sync.state];
  const save = Sync.connected() && !Sync.viewOnly() && Sync.state === 'ok' ? '<button class="link" id="save-btn" title="이 기기의 지금 내용을 바로 드라이브에 저장합니다">지금 저장</button>' : '';
  return `<div id="sync-line" class="sync ${Sync.state} small" title="구글드라이브: ${esc(Sync.msg || label)}"><span class="dot"></span><span class="sync-label">${esc(label)}</span>${save}${btn ? `<button class="link" id="sync-btn">${btn}</button>` : ''}</div>`;
}
/** 수정한 기기에서 마지막 내용을 바로 드라이브에 올린다. 다른 기기가 먼저 저장했으면 덮어쓰지 않고 선택 화면으로. */
function saveNow() {
  withDrive(async () => {
    S.profile.drive.dirty = true; await Sync.saveProfile();
    await Sync.push();
    if (Sync.state === 'ok') toast(`드라이브에 저장했습니다 (${fmtTime(S.profile.drive.lastSync)}). 다른 기기는 '새로 확인'이나 앱을 다시 열면 바로 보입니다.`, 'ok');
    else if (Sync.state === 'conflict') { S.view = 'data'; (S.ui.sub ||= {}).data = 'drive'; renderApp(); }
  });
}
function bindSyncLine() {
  const sb = $('#save-btn');
  if (sb) sb.onclick = () => saveNow();
  const b = $('#sync-btn');
  if (!b) return;
  b.onclick = () => {
    if (['conflict', 'choose', 'needpin'].includes(Sync.state) || !Sync.connected()) { S.view = 'data'; (S.ui.sub ||= {}).data = 'drive'; return renderApp(); }
    syncNow();
  };
}

// ───────── 사용자 (한 브라우저에 여러 명: users, profile:<id>, vault:<id>) ─────────
function kV(id = S.uid) { return `vault:${id}`; }
function kP(id = S.uid) { return `profile:${id}`; }
async function saveUsers() {
  await DB.set('users', S.users);
  try { localStorage.setItem('sa-last-user', S.uid || ''); } catch {}
  // 브라우저가 localStorage를 지워도 남도록 IndexedDB에도 마지막 사용자를 적어 둔다
  if (S.uid) { S.lastUser = { id: S.uid, at: new Date().toISOString() }; await DB.set('lastUser', S.lastUser); }
}
const curLock = () => S.users.find((u) => u.id === S.uid)?.lock || 'pin';
async function setUserLock(type) { const u = S.users.find((x) => x.id === S.uid); if (u) { u.lock = type; await saveUsers(); } }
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
  S.lastUser = (await DB.get('lastUser')) || null;
  S.pinUser = (await DB.get('pinUser')) || null;
}

function lock() {
  if (typeof closeDetail === 'function') closeDetail();
  S.key = null; S.store = null; S.profile = null; S.pendingImport = null; S.pendingBs = null; S.pendingVal = null;
  Drive.forget(); Sync.state = 'off'; Sync.remote = null; S.lockMode = 'unlock';
  renderLock();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) S.hiddenAt = Date.now();
  else if (S.store && S.hiddenAt && Date.now() - S.hiddenAt > AUTO_LOCK_MS) { lock(); toast('5분 넘게 자리를 비워 잠갔습니다.'); }
  else autoCheckDrive();
});
/** 다른 기기가 드라이브에 저장한 내용을 자동으로 받아온다: 앱으로 돌아올 때, 그리고 켜 둔 동안 3분마다.
 *  파일 시각만 먼저 확인하므로 바뀐 게 없으면 내려받지 않는다. 이 기기에 저장 안 된 변경이 있으면 저장부터 한다. */
async function autoCheckDrive(force = false) {
  if (!S.store || document.hidden || !Sync.connected() || !Drive.hasToken()) return;
  if (!['ok', 'pending'].includes(Sync.state)) return;
  if (!force && Date.now() - (S.lastAutoCheck || 0) < 30e3) return;
  S.lastAutoCheck = Date.now();
  await Sync.pull();
}
setInterval(() => autoCheckDrive(), 180e3);

// 화면을 아래로 당기면: 브라우저 새로고침(→ 앱이 잠김) 대신 화면·드라이브만 새로 고친다. 잠금은 상단 '잠금' 버튼.
(function pullToRefresh() {
  let y0 = null, dy = 0, ind = null;
  const THRESH = 90;
  const ensure = () => { if (!ind) { ind = document.createElement('div'); ind.className = 'ptr'; document.body.appendChild(ind); } return ind; };
  const hide = () => { if (ind) { ind.style.transform = 'translate(-50%, -60px)'; ind.classList.remove('go'); } };
  document.addEventListener('touchstart', (e) => {
    const t = e.target;
    y0 = (S.store && e.touches.length === 1 && window.scrollY <= 0 && !t.closest?.('input, textarea, select, .pat, [data-noptr]')) ? e.touches[0].clientY : null; dy = 0;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy <= 10 || window.scrollY > 0) { hide(); return; }
    const el = ensure(); const k = Math.min(dy, THRESH * 1.4);
    el.textContent = dy >= THRESH ? '놓으면 새로고침' : '당겨서 새로고침';
    el.classList.toggle('go', dy >= THRESH);
    el.style.transform = `translate(-50%, ${Math.min(k * 0.6, 70) - 30}px)`;
  }, { passive: true });
  document.addEventListener('touchend', async () => {
    const fire = y0 != null && dy >= THRESH && S.store; y0 = null;
    hide();
    if (!fire) return;
    toast('새로고침');
    if (Sync.connected() && Drive.hasToken()) { try { await syncNow(); } catch {} } else renderApp();
  }, { passive: true });
})();

// ───────── 잠금 화면 ─────────
/** 잠금 화면 배경: 앱 화면의 윤곽만(실제 숫자·글자 없음) 흐리게 그린다 */
function lockBackdrop() {
  const card = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" class="lb-card"/>`;
  const bars = [62, 74, 58, 88, 70, 96, 82, 104, 90, 112, 100, 120].map((v, i) => `<rect x="${110 + i * 46}" y="${620 - v * 2}" width="22" height="${v * 2}" rx="5" class="lb-bar${i % 3 ? '' : ' alt'}"/>`).join('');
  const line = [520, 500, 506, 470, 476, 440, 452, 410, 418, 380, 388, 350].map((v, i) => `${120 + i * 46},${v - 160}`).join(' ');
  return `<div class="lock-bg" aria-hidden="true"><svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
    <rect x="0" y="0" width="1440" height="64" class="lb-top"/>${[220, 300, 380, 460, 540, 620, 700, 780].map((x) => `<rect x="${x}" y="18" width="64" height="28" rx="14" class="lb-pill"/>`).join('')}
    ${card(60, 96, 240, 760)}${card(330, 96, 250, 120)}${card(600, 96, 250, 120)}${card(870, 96, 250, 120)}${card(1140, 96, 250, 120)}
    ${card(330, 240, 790, 420)}${bars}<polyline points="${line}" class="lb-line"/>
    ${card(1140, 240, 250, 420)}<circle cx="1265" cy="400" r="78" class="lb-ring"/><circle cx="1265" cy="400" r="78" class="lb-ring2"/>
    ${card(330, 684, 520, 172)}${card(870, 684, 520, 172)}
  </svg></div>`;
}
function renderLock() {
  document.body.classList.add('locked');
  const adding = !S.users.length || S.lockMode === 'add';
  let last = ''; try { last = localStorage.getItem('sa-last-user') || ''; } catch {}
  // 처음 고를 사용자: 이 기기 기본 사용자 → 마지막으로 연 사용자 → 첫 사용자
  const has = (id) => id && S.users.some((u) => u.id === id);
  if (!has(S.uid)) S.uid = [S.pinUser, last, S.lastUser?.id].find(has) || S.users[0]?.id || null;
  const lastU = S.users.find((u) => u.id === (S.lastUser?.id || last));
  const cur = S.users.find((u) => u.id === S.uid);
  const taken = S.users.map((u) => u.owner);
  const names = ['DAZZ', 'LaLa'].filter((n) => !taken.includes(n));
  $('#root').innerHTML = `
  <div class="lock">
    ${lockBackdrop()}
    ${themeBtn('lock-theme')}
    <div class="lock-card">
      <div class="brand">${LOGO}<span>셀프자산관리</span></div>
      ${adding ? `
        <h1>${S.users.length ? '사용자 추가' : '처음 설정'}</h1>
        <p class="muted">사용자마다 데이터가 따로 저장되고, 각자의 PIN 또는 패턴으로 암호화됩니다. 잊으면 백업 파일이나 구글드라이브 없이는 복구할 수 없습니다.</p>
        <form id="setup">
          <label>사용자<select name="owner">${names.map((n) => `<option>${n}</option>`).join('')}<option value="__custom">직접 입력</option></select></label>
          <label class="custom ${names.length ? 'hidden' : ''}">이름<input name="custom" maxlength="10" autocomplete="off"></label>
          <div id="sec-host"></div>
          <div class="row"><button class="primary" type="submit">시작하기</button>${S.users.length ? '<button type="button" class="ghost" id="add-cancel">취소</button>' : ''}</div>
        </form>` : `
        <div class="users">${S.users.map((u) => `<button type="button" class="user-chip ${u.id === S.uid ? 'on' : ''}" data-id="${u.id}">${esc(u.owner)}</button>`).join('')}<button type="button" class="user-chip add" id="add-user">+ 사용자 추가</button></div>
        <h1 class="lock-title"><span>${esc(cur.owner)}</span>님, 반갑습니다</h1>
        <p class="muted small last-login">${lastU ? (() => { const at = S.lastUser?.at ? new Date(S.lastUser.at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; return lastU.id === cur.id ? (at ? `마지막 접속 ${at}` : '') : `이 기기 마지막 접속 <b>${esc(lastU.owner)}</b>${at ? ` · ${at}` : ''}`; })() : ''}</p>
        <form id="unlock">
          <div id="sec-host"></div>
          <button class="primary" type="submit" id="unlock-go">열기</button>
          ${S.users.length > 1 ? `<label class="check inline"><input type="checkbox" id="pin-user" ${S.pinUser === cur.id ? 'checked' : ''}> 이 기기에서는 항상 ${esc(cur.owner)}(으)로 시작</label>` : ''}
        </form>
        <button class="link lock-forgot" id="reset-user">${(cur.lock || 'pin') === 'pattern' ? '패턴' : 'PIN'}을 잊었어요</button>`}
      <p class="ver"><span>v${APP_VERSION}</span><span>이 기기와 내 구글드라이브에만 저장</span></p>
    </div>
  </div>`;
  bindThemeBtn();
  if (adding) {
    const f = $('#setup');
    if (!names.length) f.owner.value = '__custom';
    f.owner.onchange = () => $('.custom', f).classList.toggle('hidden', f.owner.value !== '__custom');
    const sec = mountSecret($('#sec-host'), { type: 'pin', switchable: true, confirm: true, autocomplete: 'new-password' });
    if ($('#add-cancel')) $('#add-cancel').onclick = () => { S.lockMode = 'unlock'; renderLock(); };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const owner = f.owner.value === '__custom' ? f.custom.value.trim() : f.owner.value;
      if (!owner) return toast('이름을 입력하세요.', 'error');
      if (taken.includes(owner)) return toast('이미 있는 사용자 이름입니다.', 'error');
      const secret = sec.get();
      if (!secret) return;
      const id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      S.users.push({ id, owner, createdAt: new Date().toISOString(), lock: sec.type() });
      S.uid = id; await saveUsers();
      S.salt = crypto.getRandomValues(new Uint8Array(16));
      S.key = await deriveKey(secret, S.salt);
      S.profile = { owner, createdAt: new Date().toISOString() };
      S.store = emptyStore(owner);
      Drive.useUser(id, null);
      await DB.set(kP(), S.profile);
      await persist();
      S.lockMode = 'unlock'; S.view = 'data'; (S.ui.sub ||= {}).data = 'drive';
      renderApp();
      toast(`${owner} 사용자를 만들었습니다. 예전에 쓰던 데이터가 드라이브에 있으면 먼저 드라이브를 연결해 불러오세요.`, 'ok');
    };
  } else {
    $('.users').onclick = (e) => {
      const b = e.target.closest('.user-chip');
      if (!b) return;
      if (b.id === 'add-user') { S.lockMode = 'add'; return renderLock(); }
      S.uid = b.dataset.id; S.failCount = 0; renderLock();
    };
    const f = $('#unlock');
    const isPat = (cur.lock || 'pin') === 'pattern';
    const sec = mountSecret($('#sec-host'), { type: cur.lock || 'pin', autocomplete: 'current-password', onPattern: (secret) => tryUnlock(secret) });
    if (isPat) $('#unlock-go').classList.add('hidden'); else sec.focus();
    const pu = $('#pin-user');
    if (pu) pu.onchange = async () => {
      S.pinUser = pu.checked ? S.uid : null;
      if (S.pinUser) await DB.set('pinUser', S.pinUser); else await DB.del('pinUser');
      toast(pu.checked ? `이 기기에서는 ${cur.owner}(으)로 시작합니다.` : '마지막으로 연 사용자로 시작합니다.', 'ok');
    };
    f.onsubmit = (e) => { e.preventDefault(); if (!isPat) tryUnlock(sec.get()); };
    const tryUnlock = async (secret) => {
      if (secret == null) return;
      if (Date.now() < S.lockedUntil) { sec.reset(); return toast(`잠시 후 다시 시도하세요 (${Math.ceil((S.lockedUntil - Date.now()) / 1000)}초).`, 'error'); }
      const vault = await DB.get(kV());
      try {
        const salt = unb64(vault.salt);
        const key = await deriveKey(secret, salt);
        S.store = ensureStore(await decryptJson(key, vault));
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
        else toast(`${isPat ? '패턴' : 'PIN'}이 맞지 않습니다 (${S.failCount}/5).`, 'error');
        sec.reset(); sec.focus();
      }
    };
    $('#reset-user').onclick = async () => {
      if (!confirm(`${(cur.lock || 'pin') === 'pattern' ? '패턴' : 'PIN'}은 되찾을 수 없어서, ${cur.owner}의 데이터를 이 기기에서 지우고 새로 시작해야 합니다.\n\n다른 사용자 데이터와 구글드라이브 파일은 그대로이니, 새로 만든 뒤 드라이브에서 불러오면 됩니다(그때 예전 ${(cur.lock || 'pin') === 'pattern' ? '패턴' : 'PIN'}이 필요합니다).\n\n이 기기에서 ${cur.owner} 데이터를 지울까요?`)) return;
      await removeCurrentUser();
    };
  }
}
async function removeCurrentUser() {
  const id = S.uid;
  await DB.del(kV(id)); await DB.del(kP(id));
  try { sessionStorage.removeItem(`sa-drive-token:${id}`); } catch {}
  S.users = S.users.filter((u) => u.id !== id);
  if (S.pinUser === id) { S.pinUser = null; await DB.del('pinUser'); }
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
function barChart({ labels, series, height = 240, onClick, compact = false }) {
  const narrow = window.innerWidth < 860 || compact;
  const W = narrow ? 400 : 760, H = narrow ? Math.round(height * 0.8) : height, L = narrow ? 54 : 60, R = 8, T = 16, B = 34;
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
function hbars(items, { active, total, detail } = {}) {
  const max = Math.max(1, ...items.map((i) => i.amount));
  const sum = total ?? items.reduce((s, i) => s + i.amount, 0);
  return `<div class="hbars">${items.map((it) => `
    <button class="hbar ${active === it.name ? 'active' : ''}" data-name="${esc(it.name)}"${detail ? ` data-detail="${esc(detail)}|${esc(it.name)}"` : ''}>
      <span class="hb-name">${esc(it.name)}</span>
      <span class="hb-track"><span class="hb-fill" style="width:${(it.amount / max) * 100}%"></span></span>
      <span class="hb-val">${won(it.amount)}</span>
      <span class="hb-pct">${sum ? pct((it.amount / sum) * 100) : ''}</span>
    </button>`).join('')}</div>`;
}

// ───────── 앱 셸 ─────────
/** 상단 메뉴 가로 스크롤을 이전 위치로 되돌리고, 고른 메뉴가 화면 밖이면 보이는 곳까지만 움직인다 */
function keepNavScroll(x) {
  const nav = document.querySelector('.topbar .tabs');
  if (!nav) return;
  nav.scrollLeft = x;
  const on = nav.querySelector('button.on');
  if (!on) return;
  const n = nav.getBoundingClientRect(), b = on.getBoundingClientRect();
  if (b.left < n.left) nav.scrollLeft -= n.left - b.left + 8;
  else if (b.right > n.right) nav.scrollLeft += b.right - n.right + 8;
}
/** 메뉴 위치: 기본은 화면 폭(860px 이하 아래), 작은 ⇅ 버튼으로 고르면 이 기기에 저장 */
const NAV_NARROW = window.matchMedia('(max-width: 860px)');
function navBottom() { const p = S.profile?.navPos; return p ? p === 'bottom' : NAV_NARROW.matches; }
function applyNavPos() {
  const p = S.profile?.navPos, h = document.documentElement;
  h.classList.toggle('nav-b', p === 'bottom'); h.classList.toggle('nav-t', p === 'top');
  const b = document.querySelector('.nav-pos'); if (b) b.title = `메뉴를 ${navBottom() ? '위' : '아래'}로 옮기기`;
}
async function toggleNavPos() { S.profile.navPos = navBottom() ? 'top' : 'bottom'; applyNavPos(); await DB.set(kP(), S.profile); }
NAV_NARROW.addEventListener?.('change', () => applyNavPos());
/** 버전 표시와 새 버전 알림: 배포 때 만들어지는 version.json을 앱을 열 때·화면으로 돌아올 때·30분마다 확인 */
let UPDATE_VER = null;
const verNewer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
function verHtml() { return `<span class="app-ver">v${APP_VERSION}</span>${UPDATE_VER ? `<button class="app-upd" type="button" title="새 버전 v${UPDATE_VER} — 눌러서 적용">Update</button>` : ''}`; }
async function checkUpdate() {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const { version } = await r.json();
    if (version && verNewer(version, APP_VERSION) && version !== UPDATE_VER) { UPDATE_VER = version; const el = document.querySelector('.brand-ver'); if (el) el.innerHTML = verHtml(); }
  } catch { /* 오프라인 등은 무시 */ }
}
function renderApp() {
  if (!S.store) return renderLock();
  CASH_OPTS.includeOneOff = !!S.ui.oneOffIn; // 잠긴 뒤 늦게 끝난 동기화 등이 화면을 그리지 않도록
  document.body.classList.remove('locked');
  const st = S.store;
  if (ALIAS[S.view]) { const a = ALIAS[S.view]; S.view = a[0]; if (a[1]) (S.ui.sub ||= {})[a[0]] = a[1]; }
  if (!TABS.some((t) => t.k === S.view)) S.view = 'home';
  if (!st.transactions.length && !st.snapshots.length && !((st.broker.rows.length || st.etf.accts.length) && (S.view === 'invest' || S.view === 'check')) && S.view !== 'estate') { if (S.view !== 'data') (S.ui.sub ||= {}).data = 'import'; S.view = 'data'; }
  if (!st.transactions.length && !st.snapshots.length && !st.etf.accts.length && S.view === 'invest' && !S.ui.sub?.invest) (S.ui.sub ||= {}).invest = 'broker';
  const months = [...new Set(st.transactions.map((t) => t.month))].sort();
  if (!S.ui.month || !months.includes(S.ui.month)) S.ui.month = months.at(-1) || null;
  if (S.ui.spendMonth && !months.includes(S.ui.spendMonth)) S.ui.spendMonth = months.at(-1) || '';
  if (S.ui.spendMonth === null) S.ui.spendMonth = months.at(-1) || '';
  const hasPane = !!(st.transactions.length || st.snapshots.length || st.broker.rows.length || st.etf.accts.length);
  const navX = document.querySelector('.topbar .tabs')?.scrollLeft || 0;  // 화면을 다시 그려도 상단 메뉴 가로 스크롤 위치 유지
  $('#root').innerHTML = `
  <div class="shell">
    <header class="topbar">
      <div class="brand">${LOGO}<span class="brand-name">셀프자산관리</span><span class="brand-ver">${verHtml()}</span></div>
      <nav class="tabs"><button class="nav-pos" type="button" title="메뉴를 ${navBottom() ? '위' : '아래'}로 옮기기" aria-label="메뉴 위치 바꾸기"><svg viewBox="0 0 12 16" width="10" height="14" aria-hidden="true"><path d="M6 1 2 5h8zM6 15l4-4H2z" fill="currentColor"/></svg></button>${TABS.map((t) => `<button data-view="${t.k}" class="${S.view === t.k ? 'on' : ''}" style="--tc:${t.c}" title="${t.full}"><i class="ni" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${TAB_ICON[t.k] || ''}</svg></i><span class="tl">${t.l}</span></button>`).join('')}</nav>
      <div class="top-right">
        ${syncLine()}
        ${Sync.viewOnly() ? '<span class="pill">조회 전용</span>' : ''}
        ${themeBtn()}
        <span class="who-chip" title="마지막 저장 ${S.store.meta.savedAt ? new Date(S.store.meta.savedAt).toLocaleString('ko-KR') : '-'}">${esc(st.meta.owner)}</span>
        <button id="switch-btn" class="ghost sm" title="다른 사용자로 전환">사용자 전환</button>
        <button id="lock-btn" class="ghost sm" title="잠그기">잠금</button>
      </div>
    </header>
    <div class="body ${hasPane ? 'with-pane' : ''}">
      ${hasPane ? `<aside class="pane ${S.profile.paneOpen ? 'open' : ''}"><button class="pane-toggle" type="button"><span>${esc(TABS.find((t) => t.k === S.view)?.full || '')} 요약</span><i>▾</i></button><div class="pane-in">${summaryPane()}</div></aside>` : ''}
      <main id="main"></main>
    </div>
  </div>`;
  $('.tabs').onclick = (e) => { if (e.target.closest('.nav-pos')) return toggleNavPos(); const b = e.target.closest('[data-view]'); if (b) { closeDetail(); S.view = b.dataset.view; renderApp(); window.scrollTo(0, 0); } };
  $('#lock-btn').onclick = lock;
  $('#switch-btn').onclick = lock;
  bindThemeBtn();
  bindSyncLine();
  bindPane();
  const main = $('#main');
  main.classList.remove('krc');
  ({ home: viewHomeTab, cash: viewCash, invest: viewInvestTab, estate: viewEstate, finance: viewFinance, etc: viewEtc, check: viewCheck, data: viewData })[S.view](main, months);
  applyNavPos();
  keepNavScroll(navX);
  requestAnimationFrame(() => fitCharts());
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

// ───────── 자산 (평가액 시트 기준) ─────────
function noValuations(main, title) {
  main.innerHTML = `<header class="page-head"><h1>${title}</h1></header>
  <section class="card"><h2>자산현황(평가액) 데이터가 없습니다</h2>
  <p class="muted">구글시트 <b>자산현황</b>을 <b>파일 → 다운로드 → Microsoft Excel(.xlsx)</b>로 받은 뒤, 설정 화면의 <b>자산현황 시트 불러오기</b>에 올리세요. A=구분, B=계좌, C=기준원금, D열부터 평가일인 형식을 읽습니다.</p>
  <button class="primary" id="go-data">설정으로 가기</button></section>`;
  $('#go-data').onclick = () => { S.view = 'data'; (S.ui.sub ||= {}).data = 'import'; renderApp(); };
}
function signedBars(items, { invert = false } = {}) {
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value || 0)));
  return `<div class="sbars">${items.map((i) => `<div class="sbar"><span class="sb-name">${esc(i.name)}</span><span class="sb-track"><span class="sb-mid"></span>${i.value == null ? '' : `<span class="sb-fill ${(invert ? i.value > 0 : i.value < 0) ? 'neg' : 'pos'}" style="${i.value < 0 ? 'right:50%' : 'left:50%'};width:${(Math.abs(i.value) / max) * 50}%"></span>`}</span><span class="sb-val ${(invert ? i.value > 0 : i.value < 0) ? 'neg' : ''}">${i.value == null ? '계산 불가' : `${i.value > 0 ? '+' : ''}${i.value.toFixed(2)}%`}</span></div>`).join('')}</div>`;
}
function valDateSelect(id, dates) {
  if (!S.ui.valDate || !dates.includes(S.ui.valDate)) S.ui.valDate = dates.at(-1);
  return `<select id="${id}">${[...dates].reverse().map((d) => `<option ${d === S.ui.valDate ? 'selected' : ''}>${d}</option>`).join('')}</select>`;
}
function viewAssetSheet(main) {
  const sums = valuationSummary(S.store.valuations);
  if (!sums.length) return noValuations(main, '자산');
  const dates = sums.map((s) => s.date);
  const sel = valDateSelect('val-date', dates);
  const s = sums.find((x) => x.date === S.ui.valDate);
  const tag = (r) => (r.detail ? `<span class="pill">세부 · ${esc(r.parent)}에 포함</span>` : isDebtRecord(r) ? '<span class="pill neg">부채</span>' : assetGroup(r) ? `<span class="pill on">${assetGroup(r)}</span>` : '<span class="pill">합계 제외</span>');
  main.innerHTML = `
  <header class="page-head"><h1>자산</h1>${sel}</header>
  <p class="muted">자산현황 시트의 평가일별 평가액입니다. 평가액 변화에는 새로 넣은 돈도 포함되므로, 수익은 <b>투자</b> 화면에서 확인하세요.</p>
  <section class="kpis">
    ${ASSET_GROUPS.map((k) => `<div class="kpi"><div class="k-label">${k} 평가액</div><div class="k-val">${won(s.groups[k])}</div></div>`).join('')}
    <div class="kpi"><div class="k-label">합산 평가액</div><div class="k-val">${won(s.total)}</div></div>
  </section>
  <div class="grid2">
    <section class="card">
      <h2>${dates.length > 1 ? '자산군별 평가액 변화' : `자산군 구성 · ${s.date}`}</h2>
      ${dates.length > 1 ? barChart({ labels: dates, series: ASSET_GROUPS.map((k, i) => ({ name: k, values: sums.map((x) => x.groups[k]), color: ['var(--c-accent)', 'var(--c-income)', 'var(--warn)'][i] })) }) : hbars(ASSET_GROUPS.map((k) => ({ name: k, amount: s.groups[k] })))}
      ${dates.length < 2 ? '<p class="muted small">평가일이 하나라 추이는 아직 없습니다. 시트에 평가일 열을 추가해 다시 불러오면 변화가 그려집니다.</p>' : ''}
      <h2 class="mt">평가일별 자산군 비교</h2>
      <div class="scroll"><table class="tbl num"><thead><tr><th>평가일</th>${ASSET_GROUPS.map((k) => `<th>${k}</th>`).join('')}<th>합계</th></tr></thead>
      <tbody>${[...sums].reverse().map((x) => `<tr class="${x.date === s.date ? 'sel' : ''}"><td>${x.date}</td>${ASSET_GROUPS.map((k) => `<td>${won(x.groups[k])}</td>`).join('')}<td>${won(x.total)}</td></tr>`).join('')}</tbody></table></div>
    </section>
    <section class="card">
      <h2>부동산 평가액에서 확인된 부채 차감 (참고)</h2>
      <table class="tbl num"><tbody>
        <tr><td>부동산 평가액</td><td>${won(s.groups.부동산)}</td></tr>
        <tr><td>시트상 부채 합계 (대출·보증금)</td><td class="neg">${won(s.debt)}</td></tr>
        <tr class="sel"><td><b>부동산 평가액 − 확인된 부채</b></td><td><b>${won(s.groups.부동산 + s.debt)}</b></td></tr>
      </tbody></table>
      <p class="muted small">현금·적금 등 시트에 없는 자산과 부채가 빠져 있어 전체 순자산은 아닙니다.</p>
      ${s.details.length ? `<p class="note">세부 내역 ${s.details.length}건(${esc([...new Set(s.details.map((r) => r.parent))].join(', '))})은 상위 계좌 금액에 이미 들어 있어 합산하지 않았습니다. 기존 대시보드는 이 중 ISA를 주식에 한 번 더 더해 표시했습니다.</p>` : ''}
    </section>
  </div>
  <section class="card flush">
    <div class="pad"><h2>전체 항목 · ${s.date}</h2></div>
    <div class="scroll"><table class="tbl"><thead><tr><th>구분</th><th>계좌</th><th class="r">기준원금</th><th class="r">평가액</th><th>반영</th></tr></thead>
    <tbody>${s.rows.map((r) => `<tr class="${r.detail ? 'sub' : ''}"><td>${esc(r.detail ? `└ ${r.parent}` : r.category)}</td><td>${esc(r.account)}</td><td class="r nowrap">${r.baseline == null ? '-' : won(r.baseline)}</td><td class="r nowrap ${r.amount < 0 ? 'neg' : ''}">${won(r.amount)}</td><td>${tag(r)}</td></tr>`).join('')}</tbody></table></div>
  </section>`;
  $('#val-date').onchange = (e) => { S.ui.valDate = e.target.value; renderApp(); };
}

// ───────── 투자 (원금 대비 평가액·수익률, 투자 흐름) ─────────
function viewInvestSheet(main, months) {
  const st = S.store;
  const flowMonth = S.ui.flowMonth && months.includes(S.ui.flowMonth) ? S.ui.flowMonth : months.at(-1);
  S.ui.flowMonth = flowMonth;
  const kw = st.settings.investKeywords;
  const monthTotals = months.map((m) => investmentTransfers(st.transactions, m, kw).reduce((s, t) => s + t.amount, 0));
  const flowRows = investmentTransfers(st.transactions, flowMonth, kw);
  const flowTotal = flowRows.reduce((s, t) => s + t.amount, 0);
  const saved = savingsByMonth(st.transactions, st.settings.savingsKeywords)[flowMonth] || 0;
  const byDest = {};
  flowRows.forEach((t) => { byDest[t.category] = (byDest[t.category] || 0) + t.amount; });
  const flowHtml = `
  <section class="card">
    <h2>투자 흐름 · 월별 증권·연금·가상자산 이체</h2>
    ${barChart({ labels: months.map((m) => `${+m.slice(5)}월`), series: [{ name: '투자 이체', values: monthTotals, color: 'var(--c-accent)' }], height: 200 })}
    <div class="row between mt"><h3>${monthLabel(flowMonth)} 투자 이체</h3>${monthSelect('flow-month', months, flowMonth)}</div>
    <div class="kpis two"><div class="kpi"><div class="k-label">추정 투자·연금 계좌 이체</div><div class="k-val">${won(flowTotal)}</div></div><div class="kpi"><div class="k-label">지정 저축·투자 계좌 납입</div><div class="k-val">${won(saved)}</div></div></div>
    ${Object.keys(byDest).length ? hbars(Object.entries(byDest).map(([name, amount]) => ({ name, amount })).sort((x, y) => y.amount - x.amount)) : ''}
    <div class="scroll"><table class="tbl"><thead><tr><th>날짜</th><th>출발 계좌</th><th>대상·분류</th><th>내용</th><th class="r">금액</th></tr></thead>
    <tbody>${flowRows.map((t) => `<tr><td class="nowrap">${t.date.slice(0, 10)}</td><td>${esc(t.asset)}</td><td>${esc(t.category)}</td><td>${esc(t.description)}</td><td class="r nowrap">${won(t.amount)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">이 달에는 없습니다.</td></tr>'}</tbody></table></div>
    <p class="muted small">계좌·분류·내용에 증권, 주식, ISA, 연금, 가상자산 관련 문구가 있는 이체를 추정해 모았습니다. 기준 문구는 설정에서 바꿀 수 있습니다.</p>
  </section>`;
  if (!st.valuations.length) {
    main.innerHTML = `<header class="page-head"><h1>투자</h1></header>
    <section class="card"><h2>원금 대비 평가액·수익률</h2><p class="muted">자산현황(평가액) 시트를 불러오면 계좌별 원금, 평가액, 수익률이 계산됩니다.</p><button id="go-data2">설정으로 가기</button></section>${flowHtml}`;
    $('#go-data2').onclick = () => { S.view = 'data'; (S.ui.sub ||= {}).data = 'import'; renderApp(); };
  } else {
    const perf = performance(st.valuations, st.transactions);
    const dates = [...new Set(perf.rows.map((r) => r.date))].sort();
    const sel = valDateSelect('inv-date', dates);
    const chosen = perf.rows.filter((r) => r.date === S.ui.valDate);
    const top = chosen.filter((r) => !r.detail);
    const stats = ASSET_GROUPS.map((g) => {
      const all = top.filter((r) => r.group === g), ok = all.filter((r) => r.principal > 0);
      const p = ok.reduce((s, r) => s + r.principal, 0), v = ok.reduce((s, r) => s + r.valuation, 0);
      return { g, p, v, gain: v - p, pct: p ? (v / p - 1) * 100 : null, missing: all.length - ok.length, n: ok.length };
    });
    const tot = stats.reduce((o, x) => ({ p: o.p + x.p, v: o.v + x.v }), { p: 0, v: 0 });
    const missing = top.filter((r) => r.principal == null).map((r) => r.account);
    main.innerHTML = `
    <header class="page-head"><h1>투자</h1>${sel}</header>
    <p class="muted">시트의 기준원금(첫 평가일 기준)에 그 뒤 가계부 순납입액을 더해 원금을 계산합니다. 수익률은 (평가액 ÷ 원금 − 1)인 누적 수익률입니다.</p>
    <section class="kpis">
      ${stats.map((x) => `<div class="kpi"><div class="k-label">${x.g}</div><div class="k-val ${x.gain < 0 ? 'neg' : ''}">${x.pct == null ? '계산 불가' : `${x.pct > 0 ? '+' : ''}${x.pct.toFixed(2)}%`}</div><div class="delta">원금 ${man(x.p)} → 평가 ${man(x.v)} · 손익 ${x.gain >= 0 ? '+' : ''}${man(x.gain)}${x.missing ? ` · 원금 미확인 ${x.missing}개 제외` : ''}</div></div>`).join('')}
      <div class="kpi"><div class="k-label">합계 (참고)</div><div class="k-val">${tot.p ? `${tot.v >= tot.p ? '+' : ''}${((tot.v / tot.p - 1) * 100).toFixed(2)}%` : '-'}</div><div class="delta">원금 ${man(tot.p)} → 평가 ${man(tot.v)}</div></div>
    </section>
    ${missing.length ? `<p class="note warn">원금 미확인: ${esc(missing.join(', '))} — 합계에서 뺐습니다.</p>` : ''}
    ${perf.ambiguous.length ? `<p class="note">투자 계좌에서 나간 방향을 확정할 수 없는 이체 ${perf.ambiguous.length}건은 원금에서 자동으로 빼지 않았습니다. 수익률은 잠정치입니다.</p>` : ''}
    <div class="grid2">
      <section class="card"><h2>자산군별 누적 수익률</h2>${signedBars(stats.map((x) => ({ name: x.g, value: x.pct })))}<p class="muted small">부동산은 취득세·보유비용·매각비용을 반영하지 않습니다.</p></section>
      <section class="card"><h2>계좌별 수익률</h2>${signedBars(chosen.filter((r) => r.returnPct != null).map((r) => ({ name: r.detail ? `${r.parent} ${r.account}` : r.account, value: r.returnPct })))}</section>
    </div>
    <section class="card flush">
      <div class="pad"><h2>계좌별 원금 · 평가액 · 수익률 · ${S.ui.valDate}</h2></div>
      <div class="scroll"><table class="tbl"><thead><tr><th>구분</th><th>계좌</th><th class="r">원금</th><th class="r">평가액</th><th class="r">평가손익</th><th class="r">수익률</th><th class="r">연환산(XIRR)</th><th>원금 상태</th></tr></thead>
      <tbody>${chosen.map((r) => `<tr class="${r.detail ? 'sub' : ''}"><td>${esc(r.detail ? `└ ${r.parent}` : r.category)}</td><td>${esc(r.account)}</td><td class="r nowrap">${r.principal == null ? '미확인' : won(r.principal)}</td><td class="r nowrap">${won(r.valuation)}</td><td class="r nowrap ${r.gain < 0 ? 'neg' : ''}">${r.gain == null ? '-' : won(r.gain)}</td><td class="r nowrap ${r.returnPct < 0 ? 'neg' : ''}">${r.returnPct == null ? '-' : pct(r.returnPct)}</td><td class="r nowrap">${r.xirr == null ? '-' : pct(r.xirr)}</td><td>${esc(r.status)}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted small pad">연환산 수익률(XIRR)은 기준일 이후 평가일이 쌓여야 계산됩니다. 세부 계좌(└)는 상위 계좌에 포함되어 합계에 더하지 않습니다.</p>
    </section>
    ${flowHtml}`;
    $('#inv-date').onchange = (e) => { S.ui.valDate = e.target.value; renderApp(); };
  }
  $('#flow-month').onchange = (e) => { S.ui.flowMonth = e.target.value; renderApp(); };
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
    <table class="tbl tx"><thead><tr><th>날짜</th><th>계좌</th><th>분류</th><th>내용</th><th class="r">금액</th><th>유형</th><th>소득 아님</th><th title="보증금 인상분 같은 큰 일회성 금액은 체크하면 수입·지출 계산과 그래프에서 빠집니다">일회성</th></tr></thead>
    <tbody>${shown.map((t) => `<tr>
      <td class="nowrap">${t.date.slice(0, 10)}</td><td>${esc(t.asset)}</td>
      <td>${esc(t.category)}<span class="muted"> / ${esc(t.subcategory)}</span></td><td>${esc(t.description)}</td>
      <td class="r nowrap ${t.type === '수입' ? 'inc' : t.type === '지출' ? 'exp' : 'trf'}">${won(t.amount)}</td><td class="nowrap">${esc(t.type)}</td>
      <td class="c">${t.type === '수입' ? `<input type="checkbox" data-id="${t.id}" ${S.store.flags[t.id]?.nonIncome ? 'checked' : ''} ${Sync.viewOnly() ? 'disabled' : ''}>` : ''}</td>
      <td class="c">${t.type === '수입' || t.type === '지출' ? `<input type="checkbox" data-oo="${t.id}" ${S.store.flags[t.id]?.oneOff ? 'checked' : ''} ${Sync.viewOnly() ? 'disabled' : ''}>` : ''}</td></tr>`).join('')}</tbody></table>
    ${list.length > shown.length ? `<button class="link more" id="more">더 보기 (${nf.format(list.length - shown.length)}건 남음)</button>` : ''}
  </section>`;
  $('#f-month').onchange = (e) => { S.ui.txMonth = e.target.value; S.ui.txLimit = 200; renderApp(); };
  $('#f-type').onchange = (e) => { S.ui.txType = e.target.value; S.ui.txLimit = 200; renderApp(); };
  let tm;
  $('#f-q').oninput = (e) => { clearTimeout(tm); tm = setTimeout(() => { S.ui.txQuery = e.target.value; S.ui.txLimit = 200; renderApp(); const f = $('#f-q'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 250); };
  if ($('#more')) $('#more').onclick = () => { S.ui.txLimit += 500; renderApp(); };
  main.querySelector('tbody').onchange = async (e) => {
    const oo = e.target.dataset.oo;
    if (oo) {
      const f = S.store.flags;
      if (e.target.checked) f[oo] = { ...(f[oo] || {}), oneOff: true };
      else if (f[oo]) { delete f[oo].oneOff; if (!Object.keys(f[oo]).length) delete f[oo]; }
      await persist(); toast(e.target.checked ? '일회성으로 표시했습니다. 수입·지출 그래프에서 빠집니다.' : '일회성 표시를 해제했습니다.', 'ok');
      return;
    }
    const id = e.target.dataset.id;
    if (!id) return;
    if (e.target.checked) S.store.flags[id] = { ...(S.store.flags[id] || {}), nonIncome: true };
    else if (S.store.flags[id]) { delete S.store.flags[id].nonIncome; if (!Object.keys(S.store.flags[id]).length) delete S.store.flags[id]; }
    await persist();
    toast(e.target.checked ? '소득 아님으로 표시했습니다.' : '표시를 해제했습니다.', 'ok');
  };
}

// ───────── 데이터·설정 ─────────
// ───────── 데이터 넣기: 편한가계부(백업·엑셀) + 뱅크샐러드(ZIP) 자동 판별 ─────────
const isSqlite = (u8) => new TextDecoder('latin1').decode(u8.subarray(0, 15)) === 'SQLite format 3';
async function ingest(items) {
  const st = S.store;
  const txFiles = [];
  const pdfs = items.filter((it) => /\.pdf$/i.test(it.name) || new TextDecoder('latin1').decode(new Uint8Array(it.buffer).subarray(0, 5)) === '%PDF-');
  if (pdfs.length) { await ingestPdfs(pdfs); items = items.filter((it) => !pdfs.includes(it)); if (!items.length) { S.view = 'data'; (S.ui.sub ||= {}).data = 'import'; renderApp(); $('#ingest')?.scrollIntoView({ block: 'start' }); return; } }
  for (const it of items) {
    const u8 = new Uint8Array(it.buffer);
    const base = { name: it.name, lastModified: it.lastModified, origin: it.origin || '내 컴퓨터', driveKey: it.driveKey, driveMeta: it.driveMeta };
    try {
      if (/\.mmbak$/i.test(it.name) || isSqlite(u8)) {
        const r = parseMoneyManagerBackup(it.buffer, it.name);
        txFiles.push({ ...base, kind: '편한가계부 백업', sheetName: '전체 기간', ok: r.ok, error: r.error, transactions: r.transactions, note: r.adjust || r.future ? `잔액 수정 ${r.adjust}건·미래 예약 ${r.future}건 제외` : '' });
        continue;
      }
      if (/\.zip$/i.test(it.name)) {
        if (await zipNeedsPassword(it.buffer)) {
          if (st.settings.bsPassword) { try { await loadBanksalad({ ...base, buffer: it.buffer }, st.settings.bsPassword); continue; } catch (e) { if (e.code !== 'password') throw e; } }
          S.pendingBs = { ...base, buffer: it.buffer, needPassword: true };
          continue;
        }
        await loadBanksalad({ ...base, buffer: it.buffer }, null);
        continue;
      }
      const { rows, sheetName, sheetNames } = await readXlsxRows(it.buffer);
      if (sheetNames.includes('뱅샐현황')) { await loadBanksalad({ ...base, buffer: it.buffer }, null); continue; }
      if (isEtfWorkbook(sheetNames)) { S.pendingEtf = { ...base, ...(await readEtfShopping(it.buffer, sheetNames)) }; continue; }
      const r = parseTransactions(rows, it.name);
      txFiles.push({ ...base, kind: '편한가계부 엑셀', sheetName, ok: r.ok, error: r.error, transactions: r.transactions });
    } catch (err) {
      txFiles.push({ ...base, kind: '알 수 없음', ok: false, error: err.message || '읽기 실패', transactions: [] });
    }
  }
  if (txFiles.length) {
    const okFiles = txFiles.filter((f) => f.ok);
    S.pendingImport = { files: txFiles, plan: okFiles.length ? planImport(st.transactions, okFiles) : null };
  }
  S.view = 'data'; (S.ui.sub ||= {}).data = 'import';
  renderApp();
  $('#ingest')?.scrollIntoView({ block: 'start' });
}
async function loadBanksalad(it, password) {
  const r = await readBanksalad(it.buffer, password, it.lastModified ? new Date(it.lastModified + 9 * 3600e3).toISOString().slice(0, 19) : null);
  const p = parseBanksalad(r.rows);
  const exportedAt = r.exportedAt || today() + 'T00:00:00';
  const led = parseBanksaladLedger(r.ledgerRows || []);
  S.pendingBs = { ...it, needPassword: false, password, ok: p.ok, error: p.error, parsed: p, exportedAt, month: snapshotMonth(exportedAt),
    ledger: led.rows, range: ledgerRange(r.inner) || ledgerRange(it.name) };
}

// ───────── 증권사 거래내역 PDF ─────────
let pdfjsLoading = null;
/** pdf.js는 PDF를 처음 열 때만 같은 사이트의 vendor 폴더에서 불러온다(외부 서버 호출 없음) */
function loadPdfjs() {
  return (pdfjsLoading ||= import(new URL('./vendor/pdf.min.mjs', location.href).href).then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', location.href).href;
    return m;
  }).catch((e) => { pdfjsLoading = null; throw new Error(`PDF 읽기 도구를 불러오지 못했습니다(${e.message}). 인터넷 연결을 확인하세요.`); }));
}
/** 양식 분석용 요약: 앞 3쪽의 줄·좌표(계좌번호·주민번호·이름은 가림). 새 증권사 양식을 추가할 때 개발자에게 보내는 파일 */
function pdfDiag(pages, name) {
  const SENS = /계\s*좌\s*번\s*호|계\s*좌\s*명|성\s*명|고\s*객\s*명|예금주|실명|ID번호|주민|발급번호|조회정보/;
  const mask = (t) => (/\*/.test(t) || (/^\d{3,}(-\d+)+$/.test(t) && !/^\d{4}-\d{2}-\d{2}$/.test(t)) || /^\d{6}-/.test(t) ? '▒▒▒' : t);
  const take = (pg) => pg.map((l) => {
    const sens = SENS.test(l.text.replace(/\s+/g, ''));
    return { y: Math.round(l.y), t: l.toks.map((t) => [sens && (/\d/.test(t.s) || /[가-힣]-/.test(t) || /^\/?[가-힣]{2,4}$/.test(t.s) && l.toks.indexOf(t) > 0) ? '▒▒▒' : mask(t.s), Math.round(t.x0), Math.round(t.x1)]) };
  });
  return JSON.stringify({ app: APP_VERSION, file: name.replace(/[가-힣A-Za-z]+(?=_)/, '○'), pages: pages.length, sample: [0, 1, 2, pages.length - 1].filter((v, i, a2) => v >= 0 && a2.indexOf(v) === i && pages[v]).map((i) => ({ page: i + 1, lines: take(pages[i]) })) });
}
/** PDF 한 개 읽기: 기억한 비밀번호를 차례로 시도 → 모두 안 맞으면 code 'password' */
async function readBrokerPdf(it, passwords) {
  const pdfjs = await loadPdfjs();
  let lastErr;
  for (const pw of passwords.length ? passwords : [undefined]) {
    let pages;
    try {
      pages = await pdfToLines(it.buffer, { password: pw, pdfjs, onProgress: (i, n) => { if (n > 40) Sync.set('busy', `${it.name} 읽는 중… ${i}/${n}쪽`); } });
    } catch (e) {
      if (e.code === 'password') { lastErr = e; continue; }
      throw e;
    }
    let r;
    try { r = parseBrokerPdf(pages); } catch (e) { if (e.code === 'format') e.diag = pdfDiag(pages, it.name); throw e; }
    r.summary = summarizeFile(r);
    r.pwUsed = pw || null;
    return r;
  }
  throw lastErr;
}
const pdfPasswords = (extra) => [...new Set([extra, ...(S.store.settings.pdfPasswords || []), S.store.settings.pdfPassword].filter(Boolean))];
const mmFail = (mt) => `${mt}!${APP_VERSION}`;                       // 이 앱 버전에서 읽지 못한 파일 표시(앱이 새로워지면 다시 시도)
const markDone = (mark, mt) => mark === mt || mark === mmFail(mt);
/** 여러 PDF를 읽어 미리보기(S.pendingBroker)로 올린다. auto면 읽힌 파일은 바로 저장 */
async function ingestPdfs(items, { auto = false } = {}) {
  const st = S.store;
  const out = [];
  for (const it of items) {
    const base = { name: it.name, origin: it.origin || '내 컴퓨터', driveMeta: it.driveMeta || null };
    try {
      const r = await readBrokerPdf(it, pdfPasswords(it.password));
      out.push({ ...base, ok: true, r });
    } catch (e) {
      if (e.code === 'password') out.push({ ...base, ok: false, needPassword: true, wrong: e.wrong, buffer: it.buffer, error: e.message });
      else out.push({ ...base, ok: false, error: e.message, sample: e.sample, diag: e.diag });
    }
  }
  Sync.set(Sync.connected() ? 'ok' : 'off');
  if (auto) {
    const ok = out.filter((x) => x.ok);
    if (ok.length) saveBrokerFiles(ok, true);
    const rest = out.filter((x) => !x.ok);
    if (rest.length) S.pendingBroker = [...(S.pendingBroker || []).filter((x) => !x.ok), ...rest];
    return { saved: ok, rest };
  }
  S.pendingBroker = [...(S.pendingBroker || []).filter((x) => !out.some((o) => o.name === x.name)), ...out];
  return { saved: [], rest: out };
}
/** 읽은 PDF를 저장소에 반영(같은 계좌·기간은 교체) */
function saveBrokerFiles(list, auto = false) {
  const b = S.store.broker;
  for (const x of [...list].sort((p, q) => (p.r.from || '').localeCompare(q.r.from || ''))) {
    const r = x.r;
    const m = mergeBrokerRows(b.rows, r);
    b.rows = m.rows;
    b.files = [...b.files.filter((f) => !(f.acctKey === r.acctKey && f.from === r.from && f.to === r.to)), {
      at: new Date().toISOString(), name: x.name, format: r.format, broker: r.broker, acctKey: r.acctKey, from: r.from, to: r.to, count: r.rows.length,
      trades: r.summary.trades, excluded: r.summary.excluded, extIn: r.summary.extIn, extOut: r.summary.extOut, replaced: m.replaced, auto,
      settleBad: r.check.settle ? r.check.settle.bad.length : null, cashBad: r.check.cash ? r.check.cash.bad.map((c) => c.d) : null,
    }].sort((p, q) => p.acctKey.localeCompare(q.acctKey) || (p.from || '').localeCompare(q.from || ''));
    if (r.holdings) {
      const prev = b.stmt[r.acctKey];
      if (!prev || (prev.asOf || '') <= (r.to || '')) b.stmt[r.acctKey] = { asOf: r.to, holdings: r.holdings, cash: r.cash, holdTotal: r.holdTotal };
    }
  }
  S.brokerCache = null;
}
const brokerAnalysis = () => {
  const b = S.store.broker;
  const key = `${b.rows.length}|${b.files.length}|${Object.keys(b.flags).length}|${JSON.stringify(b.flags).length}`;
  if (S.brokerCache?.key !== key) S.brokerCache = { key, a: analyzeBroker(b.rows, { flags: b.flags }) };
  return S.brokerCache.a;
};

/** 같은 달에 더 늦게 내보낸 스냅샷이 이미 있으면 잔액은 그대로 둔다(과거 연도 파일은 가계부 내역만 쓰는 셈) */
const newerSnapshot = (b) => S.store.snapshots.find((x) => x.month === b.month && (x.exportedAt || '') > (b.exportedAt || ''));
function saveSnapshot(b) {
  const st = S.store;
  const kept = newerSnapshot(b);
  if (!kept) {
    const snap = { id: hashId(`${b.month}␟${b.exportedAt}`), month: b.month, exportedAt: b.exportedAt, source: b.name, accounts: b.parsed.accounts, holdings: b.parsed.holdings, loans: b.parsed.loans, insurance: b.parsed.insurance };
    // 같은 내보내기를 다른 기준월로 저장해 둔 것(잔액이 같은 중복)은 지운다
    st.snapshots = [...st.snapshots.filter((x) => x.month !== b.month && !(x.exportedAt === b.exportedAt && snapMisdated(x))), snap].sort((x, y) => x.month.localeCompare(y.month));
  }
  st.bsImports.push({ at: new Date().toISOString(), file: b.name, month: b.month, exportedAt: b.exportedAt, ledger: b.ledger?.length || 0, range: b.range || null, balance: !kept });
  if (b.ledger?.length) { st.bsLedger = mergeLedger(st.bsLedger, b.ledger, b.range); st.bsLedgerAt = new Date().toISOString(); }
  S.histCache = null;
}
async function markApplied(key, meta) { (S.profile.applied ||= {})[key] = meta; if (key === 'bs' && meta?.id) (S.profile.applied.bsFiles ||= {})[meta.id] = meta.modifiedTime; await DB.set(kP(), S.profile); }
const autoSources = () => !Sync.viewOnly() && S.profile?.driveRead && S.profile.autoSources !== false && Drive.canRead();

/** 동기화 버튼: 드라이브 동기화 후, PC라면 드라이브의 새 편한가계부 백업·뱅샐 ZIP을 자동 반영 */
function syncNow() {
  const wantRead = !Sync.viewOnly() && !!S.profile?.driveRead && S.profile.autoSources !== false;
  withDrive(async () => {
    if (Sync.connected()) await (S.profile.drive.dirty && !Sync.viewOnly() ? Sync.push() : Sync.pull());
    if (autoSources()) await checkDriveSources({ quiet: !Sync.connected() ? false : true });
  }, { read: wantRead });
}

/** 드라이브에서 마지막 반영 이후 새로 올라온 편한가계부 백업·뱅샐 ZIP을 찾아 바로 반영 */
async function checkDriveSources({ quiet = false } = {}) {
  const st = S.store, pr = S.profile;
  // 드라이브 내용을 아직 받지 않았으면(PIN 확인·선택 대기) 원본 자동 반영을 하지 않는다: 반영 후 저장이 드라이브를 덮어쓰는 사고 방지
  if (['needpin', 'choose', 'conflict'].includes(Sync.state)) return;
  pr.applied ||= {};
  const done = [];
  try {
    Sync.set('busy', '드라이브에서 새 가계부·뱅샐·증권사 파일 확인 중…');
    const mm = await Drive.latestMoneyManagerBackup();
    const am = pr.applied.mm, mmSkip = am && am.modifiedTime === mm?.modifiedTime && (!am.failVer || am.failVer === APP_VERSION);
    if (mm && !mmSkip) {
      let r;
      try { r = parseMoneyManagerBackup(await Drive.bytes(mm.id), mm.name); } catch (e) { r = { ok: false, error: e.message }; }
      if (!r.ok) { pr.applied.mm = { name: mm.name, modifiedTime: mm.modifiedTime, id: mm.id, failVer: APP_VERSION }; done.push(`${mm.name}: ${r.error}`); }
      if (r.ok) {
        const plan = planImport(st.transactions, [{ name: mm.name, lastModified: Date.parse(mm.modifiedTime), transactions: r.transactions }]);
        st.transactions = plan.merged;
        st.imports.push({ at: new Date().toISOString(), files: [mm.name], months: plan.months, count: plan.incomingCount, auto: true });
        done.push(`편한가계부 ${plan.months.length}개월 ${nf.format(plan.incomingCount)}건`);
      }
      if (r.ok) { pr.applied.mm = { name: mm.name, modifiedTime: mm.modifiedTime, id: mm.id }; pr.lastMm = pr.applied.mm; }
    }
    // 뱅샐 ZIP: 아직 반영하지 않은 파일을 모두 읽는다(과거 연도 파일의 가계부 내역이 있어야 과거 잔액을 복원할 수 있다). 기간이 이른 파일부터.
    pr.applied.bsFiles ||= {};
    if (pr.applied.bs?.id && !pr.applied.bsFiles[pr.applied.bs.id]) pr.applied.bsFiles[pr.applied.bs.id] = pr.applied.bs.modifiedTime;
    const zips = (await Drive.allBanksalad()).filter((f) => !markDone(pr.applied.bsFiles[f.id], f.modifiedTime))
      .sort((a, b) => (ledgerRange(a.name)?.to || '').localeCompare(ledgerRange(b.name)?.to || '') || a.modifiedTime.localeCompare(b.modifiedTime));
    let bsOk = 0, bsRows = 0, bsLocked = null;
    const bsMonths = new Set();
    for (const [i, f] of zips.entries()) {
      Sync.set('busy', `뱅샐 파일 읽는 중… ${i + 1}/${zips.length}`);
      const buf = await Drive.bytes(f.id);
      const meta = { name: f.name, modifiedTime: f.modifiedTime, id: f.id };
      const base = { name: f.name, lastModified: Date.parse(f.modifiedTime), origin: `구글드라이브 · ${fmtTime(f.modifiedTime)} 저장`, driveKey: 'bs', driveMeta: meta, buffer: buf };
      try {
        const need = await zipNeedsPassword(buf);
        if (need && !st.settings.bsPassword) throw Object.assign(new Error(), { code: 'password' });
        await loadBanksalad(base, need ? st.settings.bsPassword : null);
        const b = S.pendingBs;
        S.pendingBs = null;
        if (b.ok) { saveSnapshot(b); bsOk++; bsRows += b.ledger?.length || 0; bsMonths.add(b.month); }
        pr.applied.bsFiles[f.id] = f.modifiedTime;
        if (b.ok) { pr.applied.bs = meta; pr.lastBs = meta; }
      } catch (e) {
        if (e.code === 'password') bsLocked = { ...base, needPassword: true };
        else pr.applied.bsFiles[f.id] = mmFail(f.modifiedTime);   // 읽을 수 없는 ZIP은 이 앱 버전에서는 다시 시도하지 않는다(앱이 새로워지면 다시 시도)
      }
    }
    if (bsOk) done.push(`뱅샐 ${bsOk > 1 ? `${bsOk}개 파일 · ` : ''}${[...bsMonths].sort().map(monthLabel).join('·')} 스냅샷${bsRows ? ` · 내역 ${nf.format(bsRows)}건` : ''}`);
    if (bsLocked) { S.pendingBs = bsLocked; done.push('뱅샐 파일은 비밀번호 입력 필요(설정 화면)'); }
    const pdfs = (await Drive.brokerPdfs()).filter((f) => !markDone((pr.applied.pdf ||= {})[f.id], f.modifiedTime));
    if (pdfs.length) {
      const items = [];
      for (const f of pdfs.reverse()) items.push({ name: f.name, buffer: await Drive.bytes(f.id), origin: `구글드라이브 · ${fmtTime(f.modifiedTime)} 저장`, driveMeta: { id: f.id, modifiedTime: f.modifiedTime } });
      const res = await ingestPdfs(items, { auto: true });
      for (const x of res.saved) { pr.applied.pdf[x.driveMeta.id] = x.driveMeta.modifiedTime; done.push(`${BROKERS[x.r.broker]} ${x.r.from?.slice(0, 7) || ''}~${x.r.to?.slice(0, 7) || ''} ${nf.format(x.r.rows.length)}건`); }
      for (const x of res.rest) {
        if (x.needPassword) done.push(`${x.name}: 비밀번호 입력 필요(설정 화면)`);
        else { pr.applied.pdf[x.driveMeta.id] = mmFail(x.driveMeta.modifiedTime); done.push(`${x.name}: ${x.error}`); }
      }
    }
    await DB.set(kP(), pr);
    if (done.length) { Sync.set(Sync.connected() ? 'ok' : 'off'); await persist(); S.ui.month = null; toast(`드라이브에서 반영: ${done.join(' · ')}`, 'ok'); renderApp(); }
    else { Sync.set(Sync.connected() ? 'ok' : 'off'); if (!quiet) toast('드라이브에 새 가계부·뱅샐·증권사 파일이 없습니다.'); }
  } catch (e) { Sync.set(Sync.connected() ? 'error' : 'off', e.message); toast(e.message || '드라이브 파일 확인 실패', 'error'); }
}

function ingestCard() {
  const st = S.store, p = S.pendingImport, b = S.pendingBs, pr = S.profile || {};
  const last = (x) => (x ? `<span class="muted small">마지막: ${esc(x.name)} (${fmtTime(x.modifiedTime)})</span>` : '');
  let bsHtml = '';
  if (b?.needPassword) bsHtml = `<div class="preview"><h3>뱅크샐러드 파일 · ${esc(b.name)}</h3>
    <form id="bs-pw" class="inline-form"><label>내보낼 때 정한 비밀번호<input name="pw" type="password" required autocomplete="off"></label>
    <label class="check inline"><input type="checkbox" name="keep"> 이 비밀번호 기억 (PIN으로 암호화해 보관)</label><button class="primary">열기</button><button type="button" class="ghost" id="bs-cancel">취소</button></form></div>`;
  else if (b) {
    const prevSnap = st.snapshots.find((x) => x.month === b.month);
    const keptSnap = b.ok ? newerSnapshot(b) : null;
    const natural = b.ok ? snapshotMonth(b.exportedAt) : null;
    const offMonth = b.ok && Math.abs(monthsDiff(b.month, natural)) > 1;
    const preview = b.ok ? snapshotSummary({ ...b.parsed, month: b.month, exportedAt: b.exportedAt }, st.bsConfig) : null;
    bsHtml = `<div class="preview"><h3>뱅크샐러드 미리보기 · ${esc(b.name)}</h3>
    ${b.ok ? `<ul class="plan">
      <li>내보낸 시각 <b>${esc(fmtDateTime(b.exportedAt))}</b> → <label class="inline-label">기준월 <input type="month" id="bs-month" value="${b.month}"></label> ${keptSnap ? `<span class="muted">이 달에는 더 늦게 내보낸 스냅샷(${esc(fmtDateTime(keptSnap.exportedAt))})이 있어 잔액은 그대로 두고 가계부 내역만 합칩니다</span>` : prevSnap ? '<span class="warn">이 달 스냅샷을 새 파일로 바꿉니다</span>' : '<span class="muted">새 달</span>'}</li>
      ${offMonth ? `<li class="warn">기준월이 내보낸 달(${monthLabel(natural)})과 다릅니다. 뱅샐 잔액은 고른 기간과 상관없이 <b>내보낸 날의 값</b>이라 과거 달로 저장해도 그때 잔액이 되지 않습니다. 이렇게 저장하면 화면에서는 내보낸 달로 바로잡아 표시하고, 과거 흐름은 가계부 내역으로 복원합니다.</li>` : ''}
      <li>계좌·자산 ${b.parsed.accounts.filter((a) => a.side === 'asset').length}개 · 부채 ${b.parsed.accounts.filter((a) => a.side === 'debt').length}개 · 보유 종목 ${b.parsed.holdings.length}개 · 대출 ${b.parsed.loans.length}건 · 보험 ${b.parsed.insurance.length}건</li>
      ${b.parsed.accounts.filter((a) => a.dup).map((a) => `<li class="muted">${esc(a.name)} ${won(a.amount)}: ${esc(a.dup)}</li>`).join('')}
      <li>순자산 미리보기 <b>${won(preview.net)}</b> (총자산 ${man(preview.assets)} − 부채 ${man(preview.debt)}, 지분·제외 보정 반영)</li>
      <li>가계부 내역 ${nf.format(b.ledger?.length || 0)}건${b.range ? ` (${b.range.from} ~ ${b.range.to})` : ''} → 분류 점검과 <b>과거 월말 잔액 복원</b>에 사용 (수입·지출 통계는 편한가계부 기준 유지)</li>
      <li class="muted">고객정보(이름·신용점수) 영역은 읽지 않습니다.</li>
    </ul><div class="row"><button class="primary" id="bs-ok">저장</button><button class="ghost" id="bs-cancel">취소</button></div>` : `<p class="neg">${esc(b.error)}</p><button class="ghost" id="bs-cancel">닫기</button>`}</div>`;
  }
  const txHtml = p ? `<div class="preview">
      <h3>편한가계부 미리보기</h3>
      <table class="tbl"><thead><tr><th>파일</th><th>종류</th><th class="r">거래</th><th>결과</th></tr></thead><tbody>
      ${p.files.map((f) => `<tr><td>${esc(f.name)}<div class="muted small">${esc(f.origin || '')}</div></td><td>${esc(f.kind || '')}</td><td class="r">${f.ok ? nf.format(f.transactions.length) : '-'}</td><td class="${f.ok ? '' : 'neg'}">${f.ok ? `읽음${f.note ? `<div class="muted small">${esc(f.note)}</div>` : ''}` : esc(f.error)}</td></tr>`).join('')}
      </tbody></table>
      ${p.plan ? `<ul class="plan">
        <li>대상 기간: ${p.plan.months.length ? `${monthLabel(p.plan.months[0])} ~ ${monthLabel(p.plan.months.at(-1))} (${p.plan.months.length}개월)` : '없음'}</li>
        <li>새로 추가되는 월 ${p.plan.newMonths.length}개 · 기존 내역을 교체하는 월 ${p.plan.replacedMonths.length}개</li>
        <li>저장될 거래 ${nf.format(p.plan.incomingCount)}건 (같은 내용 중복 ${p.plan.duplicatesRemoved}건 제외) → 전체 ${nf.format(p.plan.merged.length)}건</li>
        ${p.plan.conflicts.slice(0, 5).map((c) => `<li class="warn">${monthLabel(c.month)}이(가) 여러 파일에 있습니다. 나중에 수정된 <b>${esc(c.used)}</b>를 씁니다.</li>`).join('')}
      </ul>
      <div class="row"><button class="primary" id="imp-ok" ${p.plan.incomingCount ? '' : 'disabled'}>저장</button><button class="ghost" id="imp-cancel">취소</button></div>` : ''}
    </div>` : '';
  const brHtml = brokerPendingHtml();
  return `<section class="card ${Sync.viewOnly() ? 'hidden' : ''}" id="ingest">
    <h2>① 자료 넣기 <span class="muted small">매달 한 번 · 원본 파일 → 이 기기</span></h2>
    <div class="ingest-grid">
      <div class="src">
        <h3>가. 편한가계부 <span class="muted small">수입·지출</span></h3>
        <p class="muted small">편한가계부에서 <b>구글드라이브 백업</b>을 한 뒤 아래 버튼을 누르면, 드라이브에서 가장 최근 백업(.mmbak)을 찾아 전체 기간을 반영합니다.</p>
        <div class="row"><button class="primary" id="mm-drive">드라이브에서 최신 백업 가져오기</button></div>${last(pr.lastMm)}
      </div>
      <div class="src">
        <h3>나. 뱅크샐러드 <span class="muted small">잔액·증권·대출</span></h3>
        <p class="muted small">뱅크샐러드 <b>설정 → 데이터 내보내기 → 파일로 받기</b>로 받은 ZIP을 구글드라이브에 저장해 두면 버튼으로, 아니면 아래에 끌어다 놓으세요. 잔액은 기간과 상관없이 <b>내보낸 날</b> 값이 저장됩니다. <b>과거 연도 파일</b>도 같은 폴더에 두면 가계부 내역으로 과거 월말 잔액을 복원합니다('드라이브 새 파일 확인·반영'이 모두 읽습니다).</p>
        <div class="row"><button id="bs-drive">드라이브에서 최신 파일 가져오기</button></div>${last(pr.lastBs)}
      </div>
      <div class="src">
        <h3>다. 증권사 거래내역 PDF <span class="muted small">매매·실현손익</span></h3>
        <p class="muted small">월초에 증권사에서 <b>지난달 거래내역 PDF</b>(키움: 잔고 및 거래 명세서 / 미래에셋: 거래내역서)를 받아 <b>셀프자산관리 폴더</b> 또는 편한가계부 백업·뱅샐 파일이 있는 폴더에 올리세요. 비밀번호는 앱에서 한 번 입력하면 기억합니다.</p>
        <div class="row"><button id="pdf-drive">드라이브에서 새 PDF 가져오기</button></div>${st.broker.files.length ? `<span class="muted small">반영된 파일 ${st.broker.files.length}개 · 마지막 ${esc(st.broker.files.reduce((m, f) => (f.at > m.at ? f : m)).name)}</span>` : ''}
      </div>
    </div>
    <label class="drop" id="drop">
      <input type="file" id="file" accept=".xlsx,.mmbak,.zip,.pdf" multiple hidden>
      <b>파일을 끌어다 놓거나 눌러서 선택</b>
      <span class="muted">편한가계부 백업(.mmbak)·엑셀(.xlsx), 뱅크샐러드 ZIP, 증권사 거래내역 PDF, ETF쇼핑 포트폴리오 엑셀을 자동으로 구분합니다. 파일은 이 기기 안에서만 읽고 원본은 보관하지 않습니다.</span>
    </label>
    ${bsHtml}${txHtml}${brHtml}${etfPendingHtml()}
    <div class="row mt-s"><button id="src-check">드라이브 새 파일 확인·반영</button><button id="src-all" class="ghost" title="이미 반영한 파일도 모두 다시 읽습니다. 같은 기간은 새 내용으로 바뀌고 중복되지 않습니다.">드라이브 자료 전부 다시 불러오기</button>
      <label class="check inline wrap-ok"><input type="checkbox" id="auto-src" ${pr.autoSources !== false ? 'checked' : ''}> 드라이브와 맞출 때 드라이브에 올라온 새 편한가계부 백업·뱅샐·증권사 PDF를 자동 반영</label></div>
    ${pdfPasswords().length ? `<p class="muted small">증권사 PDF 비밀번호 ${pdfPasswords().length}개를 기억하고 있습니다(PIN으로 암호화 보관, 파일마다 맞는 것을 자동으로 씁니다). <button class="link" id="pdf-forget">모두 잊기</button></p>` : ''}
    ${st.settings.bsPassword ? '<p class="muted small">뱅크샐러드 비밀번호를 기억하고 있습니다(자동 반영에 사용). <button class="link" id="bs-forget">잊기</button></p>' : '<p class="muted small">자동 반영하려면 뱅샐 파일을 한 번 열 때 "비밀번호 기억"을 체크하세요.</p>'}
  </section>`;
}
function etfPendingHtml() {
  const p = S.pendingEtf;
  if (!p) return '';
  const who = S.users.find((u) => u.id === S.uid)?.name || '지금 로그인한 사람';
  const nT = p.accts.reduce((n, a) => n + a.trades.length, 0);
  return `<div class="preview" id="etf-preview"><h3>ETF쇼핑 포트폴리오 미리보기 <span class="muted small">${esc(p.name)}</span></h3>
    <p class="note warn">이 자료는 <b>${esc(who)}</b>의 투자 자료로 저장됩니다. 다른 사람 자료라면 취소하고 그 사람으로 로그인해서 올려 주세요.</p>
    <div class="scroll"><table class="tbl num"><thead><tr><th>계좌</th><th>구분</th><th>거래</th><th>기간</th><th>보유 종목</th></tr></thead><tbody>
    ${p.accts.map((a) => `<tr><td>${esc(a.name)}</td><td>${esc(a.owner)}</td><td>${nf.format(a.trades.length)}</td><td class="nowrap">${a.trades.length ? `${a.trades[0].d} ~ ${a.trades.at(-1).d}` : '-'}</td><td>${a.hold.length}</td></tr>`).join('')}
    </tbody></table></div>
    <ul class="plan muted small"><li>계좌 이름 앞에 '이름)'이 붙은 계좌(예: 시환) 키움_연금)는 그 이름으로 묶어 따로 볼 수 있습니다.</li>
      <li>ETF쇼핑 파일은 전체 기록이 들어 있어, 저장하면 이전에 올린 ETF쇼핑 자료를 통째로 바꿉니다.</li>
      <li>월말 평가는 월말 보유 수량 × 그 달 마지막 거래일 종가로 계산합니다. 이 자료에는 예수금·입출금·배당이 없어 해당 항목은 '자료 없음'으로 표시합니다.</li>
      ${p.accts.some((a) => a.weekend) ? `<li>주말 날짜 거래가 있습니다(${esc([...new Set(p.accts.flatMap((a) => a.weekend || []))].slice(0, 3).join(', '))}). 기존 보유분을 한 번에 옮겨 적은 날로 보고 그대로 씁니다.</li>` : ''}</ul>
    ${p.warn.length ? `<p class="warn small">점검 필요: ${p.warn.map(esc).join(' / ')}</p>` : ''}
    <div class="row"><button class="primary" id="etf-ok" ${nT ? '' : 'disabled'}>저장 (${p.accts.length}개 계좌 · 거래 ${nf.format(nT)}건)</button><button class="ghost" id="etf-cancel">취소</button></div>
  </div>`;
}
/** 비밀번호가 필요한 파일을 사람(파일명 첫 마디)별로 세어 보여 준다 */
function pwGroups(list) {
  const g = new Map();
  for (const x of list) { const k = x.name.includes('_') ? x.name.split('_')[0] : x.name.replace(/\.pdf$/i, ''); g.set(k, (g.get(k) || 0) + 1); }
  const arr = [...g];
  return arr.length > 6 ? `${arr.length}개 묶음(${arr.slice(0, 5).map(([k, n]) => `${esc(k)} ${n}`).join(', ')} 등)` : arr.map(([k, n]) => `${esc(k)} ${n}개`).join(' · ');
}
function brokerPendingHtml() {
  const list = S.pendingBroker || [];
  if (!list.length) return '';
  const needPw = list.filter((x) => x.needPassword);
  const ok = list.filter((x) => x.ok), bad = list.filter((x) => !x.ok && !x.needPassword);
  const period = (r) => `${r.from || '?'} ~ ${r.to || '?'}`;
  const checkTxt = (r) => {
    const out = [];
    if (r.check.settle) out.push(r.check.settle.bad.length ? `<span class="warn">결제 기록 불일치 ${r.check.settle.bad.length}일</span>` : `결제 기록 ${r.check.settle.days}일 일치`);
    if (r.check.cash) out.push(r.check.cash.bad.length ? `<span class="warn">예수금 흐름 차이 ${r.check.cash.bad.length}일(${r.check.cash.bad.slice(0, 3).map((c) => c.d.slice(5)).join(', ')})</span>` : `예수금 흐름 ${r.check.cash.days}일 일치`);
    if (r.holdings) out.push(`명세서 보유 종목 ${r.holdings.length}개`);
    return out.join(' · ');
  };
  return `<div class="preview" id="pdf-preview"><h3>증권사 PDF 미리보기</h3>
    ${needPw.length ? `<form id="pdf-pw" class="inline-form"><label>비밀번호가 필요한 PDF ${needPw.length}개: ${pwGroups(needPw)}${needPw.some((x) => x.wrong) ? ' <span class="neg small">기억한 비밀번호와 방금 넣은 비밀번호로는 열리지 않았습니다</span>' : ''}<input name="pw" type="password" required autocomplete="off" inputmode="numeric" placeholder="비밀번호 하나씩 넣어 주세요"></label>
      <label class="check inline"><input type="checkbox" name="keep" checked> 열린 비밀번호는 기억 (PIN으로 암호화해 보관, 파일마다 알아서 맞는 것을 씁니다)</label><button class="primary">열기</button>
      <p class="muted small">사람마다 비밀번호가 다르면 하나 넣고 열기 → 열린 파일은 바로 반영 대기, 남은 파일은 이어서 다음 비밀번호를 물어봅니다.</p></form>` : ''}
    ${ok.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>파일</th><th>양식·계좌</th><th>기간</th><th class="r">거래</th><th class="r">매매</th><th class="r">집계 제외</th><th class="r">외부 입금</th><th class="r">외부 출금</th><th>검증</th></tr></thead><tbody>
      ${ok.map((x) => `<tr><td>${esc(x.name)}<div class="muted small">${esc(x.origin)}</div></td><td>${esc(FORMATS[x.r.format])}<div class="muted small">${esc(BROKERS[x.r.broker])} ${esc(x.r.acct)}</div></td><td class="nowrap">${period(x.r)}</td>
        <td class="r">${nf.format(x.r.rows.length)}</td><td class="r">${nf.format(x.r.summary.trades)}</td><td class="r">${nf.format(x.r.summary.excluded)}</td><td class="r nowrap">${won(x.r.summary.extIn)}</td><td class="r nowrap">${won(x.r.summary.extOut)}</td><td class="small">${checkTxt(x.r)}</td></tr>`).join('')}
      </tbody></table></div>
      <ul class="plan muted small"><li>같은 계좌의 같은 기간 거래는 새 파일 내용으로 바꿉니다(중복 없음).</li><li>집계 제외: 미래에셋 결제 기록(매매와 같은 금액이 한 번 더 적힘)·키움 원화대용(미국주식 주문용 내부 처리).</li>
      ${ok.some((x) => x.r.summary.guess) ? '<li>출처가 적혀 있지 않은 입금(키움)은 <b>외부 입금</b>으로 봅니다. 투자 → 증권사 실적에서 바꿀 수 있습니다.</li>' : ''}</ul>
      <div class="row"><button class="primary" id="pdf-ok">저장</button><button class="ghost" id="pdf-cancel">취소</button></div>` : `<div class="row"><button class="ghost" id="pdf-cancel">닫기</button></div>`}
    ${bad.map((x) => `<p class="neg small">${esc(x.name)}: ${esc(x.error)}${x.sample ? `<br><span class="muted">첫 줄: ${esc(x.sample.slice(0, 120))}</span><br><span class="muted">새 증권사 양식이면 이 PDF로 읽기 기능을 추가할 수 있습니다.</span>${x.diag ? ` <button type="button" class="link pdf-diag" data-n="${esc(x.name)}">양식 분석 파일 받기(계좌·주민번호 가림)</button>` : ''}` : ''}</p>`).join('')}
  </div>`;
}
function bindIngest() {
  const st = S.store;
  if (!$('#ingest')) return;
  const fromFiles = async (files) => {
    if (!files.length) return;
    await ingest(await Promise.all([...files].map(async (f) => ({ name: f.name, lastModified: f.lastModified, buffer: await f.arrayBuffer() }))));
  };
  $('#file').onchange = (e) => fromFiles(e.target.files);
  const drop = $('#drop');
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); fromFiles(e.dataTransfer.files); };
  const fromDrive = (finder, key, what) => withDrive(async () => {
    const f = await finder();
    if (!f) return toast(`드라이브에서 ${what} 파일을 찾지 못했습니다.`, 'error');
    toast(`${f.name} 내려받는 중…`);
    const buf = await Drive.bytes(f.id);
    const meta = { name: f.name, modifiedTime: f.modifiedTime, id: f.id };
    S.profile[key] = meta;
    await DB.set(kP(), S.profile);
    await ingest([{ name: f.name, lastModified: Date.parse(f.modifiedTime), buffer: buf, origin: `구글드라이브 · ${fmtTime(f.modifiedTime)} 저장`, driveKey: key === 'lastMm' ? 'mm' : 'bs', driveMeta: meta }]);
  }, { read: true });
  $('#src-check').onclick = () => withDrive(() => checkDriveSources(), { read: true });
  $('#src-all').onclick = () => withDrive(async () => {
    if (!confirm('드라이브의 가계부·뱅샐·증권사 파일을 처음부터 모두 다시 읽습니다. 같은 기간은 새 내용으로 바뀌며 중복되지 않습니다. 계속할까요?')) return;
    S.profile.applied = {}; S.pendingBroker = null; await DB.set(kP(), S.profile);
    await checkDriveSources();
  }, { read: true });
  document.querySelectorAll('.pdf-diag').forEach((b) => { b.onclick = () => {
    const x = (S.pendingBroker || []).find((y) => y.name === b.dataset.n);
    if (!x?.diag) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([x.diag], { type: 'application/json' }));
    a.download = `pdf_양식분석_${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }; });
  $('#auto-src').onchange = async (e) => { S.profile.autoSources = e.target.checked; await DB.set(kP(), S.profile); };
  $('#mm-drive').onclick = () => fromDrive(() => Drive.latestMoneyManagerBackup(), 'lastMm', '편한가계부 백업(.mmbak)');
  $('#bs-drive').onclick = () => fromDrive(() => Drive.latestBanksalad(), 'lastBs', '뱅크샐러드 ZIP');
  const p = S.pendingImport;
  if (p?.plan) {
    $('#imp-ok').onclick = async () => {
      st.transactions = p.plan.merged;
      st.imports.push({ at: new Date().toISOString(), files: p.files.filter((f) => f.ok).map((f) => f.name), months: p.plan.months, count: p.plan.incomingCount });
      for (const f of p.files) if (f.ok && f.driveMeta) await markApplied(f.driveKey, f.driveMeta);
      await persist();
      S.pendingImport = null; S.ui.month = null; S.ui.spendMonth = null;
      toast(`${p.plan.months.length}개월 ${nf.format(p.plan.incomingCount)}건을 저장했습니다.`, 'ok');
      if (!S.pendingBs) { S.view = st.snapshots.length ? 'home' : 'cash'; (S.ui.sub ||= {}).cash = 'flow'; }
      renderApp();
    };
  }
  if ($('#imp-cancel')) $('#imp-cancel').onclick = () => { S.pendingImport = null; renderApp(); };
  if ($('#bs-cancel')) $('#bs-cancel').onclick = () => { S.pendingBs = null; renderApp(); };
  const pw = $('#bs-pw');
  if (pw) pw.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await loadBanksalad(S.pendingBs, pw.pw.value);
      if (pw.keep.checked) { st.settings.bsPassword = pw.pw.value; await persist(); }
      renderApp();
    } catch (err) { toast(err.message || '열지 못했습니다.', 'error'); pw.pw.select(); }
  };
  if ($('#bs-forget')) $('#bs-forget').onclick = async () => { delete st.settings.bsPassword; await persist(); renderApp(); };
  if ($('#pdf-forget')) $('#pdf-forget').onclick = async () => { delete st.settings.pdfPassword; delete st.settings.pdfPasswords; await persist(); renderApp(); };
  $('#pdf-drive').onclick = () => withDrive(async () => {
    toast('드라이브에서 증권사 PDF를 찾는 중…');
    const files = await Drive.brokerPdfs();
    const fresh = files.filter((f) => !markDone((S.profile.applied?.pdf || {})[f.id], f.modifiedTime));
    if (!files.length) return toast('셀프자산관리 폴더(또는 편한가계부 백업·뱅샐 폴더)에 PDF가 없습니다.', 'error');
    const pick = fresh.length ? fresh : files.slice(0, 1);
    const items = [];
    for (const f of pick.reverse()) items.push({ name: f.name, buffer: await Drive.bytes(f.id), origin: `구글드라이브 · ${fmtTime(f.modifiedTime)} 저장`, driveMeta: { id: f.id, modifiedTime: f.modifiedTime } });
    await ingestPdfs(items);
    renderApp(); $('#pdf-preview')?.scrollIntoView({ block: 'start' });
  }, { read: true });
  const ppw = $('#pdf-pw');
  if (ppw) ppw.onsubmit = async (e) => {
    e.preventDefault();
    const pw = ppw.pw.value, keep = ppw.keep.checked;
    const waiting = S.pendingBroker.filter((x) => x.needPassword);
    S.pendingBroker = S.pendingBroker.filter((x) => !x.needPassword);
    toast('PDF 읽는 중…');
    await ingestPdfs(waiting.map((x) => ({ name: x.name, buffer: x.buffer, origin: x.origin, driveMeta: x.driveMeta, password: pw })));
    const opened = S.pendingBroker.filter((x) => x.ok && x.r.pwUsed === pw).length, left = S.pendingBroker.filter((x) => x.needPassword).length;
    if (keep && opened) { const set = new Set([...(st.settings.pdfPasswords || []), st.settings.pdfPassword, pw].filter(Boolean)); st.settings.pdfPasswords = [...set].slice(-12); delete st.settings.pdfPassword; await persist(); }
    toast(opened ? `${opened}개를 열었습니다.${left ? ` 남은 ${left}개는 다른 비밀번호가 필요합니다.` : ''}` : '이 비밀번호로는 열리지 않았습니다. 다른 사람 파일이면 그 사람 비밀번호를 넣어 보세요.', opened ? 'ok' : 'error');
    renderApp(); $('#pdf-preview')?.scrollIntoView({ block: 'start' });
  };
  if ($('#pdf-cancel')) $('#pdf-cancel').onclick = () => { S.pendingBroker = null; renderApp(); };
  if ($('#etf-cancel')) $('#etf-cancel').onclick = () => { S.pendingEtf = null; renderApp(); };
  if ($('#etf-ok')) $('#etf-ok').onclick = async () => {
    const p = S.pendingEtf;
    st.etf = { accts: p.accts, warn: p.warn, at: new Date().toISOString(), file: p.name };
    S.imCache = null; S.pendingEtf = null;
    await persist();
    toast(`ETF쇼핑 ${p.accts.length}개 계좌를 반영했습니다.`, 'ok');
    go('invest', 'sum');
  };
  if ($('#pdf-ok')) $('#pdf-ok').onclick = async () => {
    const ok = S.pendingBroker.filter((x) => x.ok);
    saveBrokerFiles(ok);
    for (const x of ok) if (x.driveMeta) ((S.profile.applied ||= {}).pdf ||= {})[x.driveMeta.id] = x.driveMeta.modifiedTime;
    await DB.set(kP(), S.profile);
    await persist();
    S.pendingBroker = S.pendingBroker.filter((x) => !x.ok);
    toast(`증권사 거래 ${nf.format(ok.reduce((n, x) => n + x.r.rows.length, 0))}건을 반영했습니다.`, 'ok');
    if (!S.pendingBroker.length) { S.pendingBroker = null; go('invest', 'broker'); return; }
    renderApp();
  };
  if ($('#bs-month')) $('#bs-month').onchange = (e) => { if (e.target.value) { S.pendingBs.month = e.target.value; renderApp(); } };
  if ($('#bs-ok')) $('#bs-ok').onclick = async () => {
    const b = S.pendingBs;
    const keptOld = !!newerSnapshot(b);
    saveSnapshot(b);
    if (b.driveMeta) await markApplied('bs', b.driveMeta);
    await persist();
    S.pendingBs = null; S.ui.snapMonth = b.month;
    toast(keptOld ? `가계부 내역 ${nf.format(b.ledger?.length || 0)}건을 합쳤습니다. 잔액은 더 늦게 내보낸 스냅샷을 그대로 씁니다.` : `${monthLabel(b.month)} 자산 스냅샷을 저장했습니다.`, 'ok');
    if (!S.pendingImport) S.view = 'asset';
    renderApp();
  };
}

function flowGuide(cur) {
  const on = (k) => (cur === k ? 'on' : '');
  return `<section class="card flow-guide">
    <h2>데이터는 이렇게 움직입니다</h2>
    <ol class="flow3">
      <li class="${on('import')}"><b>① 자료 넣기</b><span>편한가계부·뱅크샐러드·증권사 PDF 같은 <b>원본 파일</b>을 읽어 이 기기 안에서 정리합니다. 원본 파일은 바뀌지 않습니다.</span></li>
      <li class="${on('drive')}"><b>② 드라이브에 저장 (백업)</b><span>정리된 결과와 직접 입력한 내용(부동산·기타 등)을 PIN으로 잠가 드라이브의 <b>${esc(S.store.meta.owner)}.json</b> 한 파일에 <b>자동</b>으로 저장합니다.</span></li>
      <li class="${on('drive')}"><b>③ 다른 기기에서 불러오기</b><span>폰·다른 PC에서 같은 구글 계정으로 연결하고 같은 PIN을 넣으면 ②의 파일을 그대로 받아옵니다. 원본 자료를 다시 넣을 필요가 없습니다.</span></li>
    </ol>
    <p class="small warn">새 기기·브라우저 기록 삭제 후에는 <b>③ 불러오기를 먼저</b> 하세요. 자료부터 넣으면 드라이브의 예전 내용과 엇갈릴 수 있습니다(이 경우 앱이 저장을 멈추고 묻습니다).</p>
  </section>`;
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
    body = `<p>구글 계정으로 연결하면,</p>
      <ul class="facts"><li>드라이브에 <b>${esc(S.store.meta.owner)}.json</b>이 <b>이미 있으면</b> → 그 내용을 이 기기로 불러옵니다(③). 저장할 때의 PIN을 묻습니다.</li>
      <li><b>없으면</b> → 이 기기 내용으로 새로 만들고, 이후 바뀔 때마다 자동 저장합니다(②).</li></ul>
      <div class="row"><button class="primary" id="drv-connect">구글드라이브 연결</button></div>
      <p class="muted small">파일은 PIN으로 암호화되어 구글도 내용을 볼 수 없습니다.</p>`;
  } else {
    const st = { ok: '드라이브와 같음', busy: Sync.msg, pending: '드라이브에 아직 저장 안 됨', login: '구글 로그인 필요', conflict: '드라이브와 내용이 다름', choose: '불러올지 선택 필요', needpin: 'PIN 확인 필요', error: Sync.msg }[Sync.state] || '-';
    body = `<ul class="facts">
        <li>드라이브 파일: <b>${esc(d.fileName)}</b> <span class="muted">(${esc(d.email || '')})</span></li>
        <li>지금 상태: <b>${esc(st)}</b> · 마지막 확인 ${fmtTime(d.lastSync)}</li>
        <li>이 기기 역할: ${Sync.viewOnly() ? '<b>조회 전용</b> — 드라이브 내용을 받아 보기만 합니다(③)' : '<b>저장하는 기기</b> — 바꾼 내용이 바로 드라이브에 저장됩니다(②)'}</li>
      </ul>
      ${['conflict', 'choose'].includes(Sync.state) && r ? `<div class="choose">
        <p><b>${esc(Sync.msg)}.</b> 어느 쪽을 남길지 고르세요. 잘 모르겠으면 <b>드라이브 내용 불러오기</b>가 안전합니다.</p>
        ${countsTable(storeCounts(S.store), r.counts || null)}
        ${r.counts ? '' : '<p class="muted small">이 드라이브 파일은 예전 형식이라 건수를 미리 볼 수 없습니다. 불러오면 확인할 수 있습니다.</p>'}
        <div class="row">
          <button class="primary" id="drv-take">드라이브 내용 불러오기 (${fmtTime(r.savedAt)} 저장)</button>
          ${Sync.viewOnly() ? '' : `<button class="danger" id="drv-keep">이 기기 내용으로 드라이브 덮어쓰기</button>`}
        </div>
        <ul class="facts small muted"><li><b>불러오기</b>를 고르면: 이 기기에서 아직 드라이브에 저장 안 된 변경이 사라집니다.</li>
        ${Sync.viewOnly() ? '' : '<li><b>덮어쓰기</b>를 고르면: 다른 기기가 드라이브에 저장한 변경이 사라집니다. (드라이브 저장 기록에는 남아 되돌릴 수 있습니다)</li>'}</ul></div>` : ''}
      ${Sync.state === 'needpin' ? `<div class="choose"><p><b>${Sync.remote?.restore ? '이 저장본을 만들 때의 PIN' : '드라이브 파일을 저장했던 PIN'}</b>을 입력하세요. 이 기기에서 새로 만든 PIN과 다를 수 있습니다.</p>
        <form id="drv-pin" class="inline-form"><div id="sec-host-drv"></div><button class="primary">확인</button></form>
        <p class="muted small">${Sync.remote?.restore ? '되돌린 뒤에도 이 기기의 PIN은 그대로입니다.' : '확인되면 이 기기의 잠금도 같은 PIN으로 바뀝니다.'} 확인 전까지는 드라이브에 저장하지 않습니다.</p></div>` : ''}
      <div class="row">${Sync.viewOnly() ? '' : '<button class="primary" id="drv-save">지금 드라이브에 저장</button>'}<button id="drv-sync">지금 드라이브와 맞추기</button><button class="ghost" id="drv-off">연결 해제</button></div>
      <p class="muted small">${Sync.viewOnly() ? '' : "'지금 저장'은 이 기기의 마지막 내용을 바로 드라이브에 올립니다(평소에도 고칠 때마다 자동 저장됩니다). "}'맞추기'는 이 기기에서 바꾼 게 있으면 저장하고, 다른 기기가 저장한 게 있으면 불러옵니다. 둘 다 바뀌었으면 고르게 합니다.</p>`;
  }
  return `<section class="card" id="drive-card">
    <h2>② 드라이브에 저장 · ③ 불러오기</h2>${body}
    <label class="check"><input type="checkbox" id="view-only" ${Sync.viewOnly() ? 'checked' : ''}> 이 기기는 조회 전용 (폰 권장: 드라이브 내용을 받아 보기만 하고, 이 기기에서 저장하지 않습니다)</label>
  </section>`;
}
function revisionsCard() {
  const d = S.profile?.drive;
  if (!d?.fileId) return '';
  const R = S.ui.revs;
  return `<section class="card" id="rev-card">
    <h2>예전 저장본으로 되돌리기</h2>
    <p class="muted">드라이브는 ${esc(d.fileName)}을 저장할 때마다 이전 내용을 따로 보관합니다(보통 30일). 잘못 덮어썼다면 여기서 그 전 시점으로 되돌릴 수 있습니다.</p>
    <div class="note small"><b>되돌리면 그 시점 이후 바뀐 내용은 사라집니다.</b>
      <ul class="facts"><li>가계부·뱅샐·증권사 PDF처럼 <b>드라이브에 원본 파일이 있는 자료</b> → 되돌린 뒤 '드라이브 새 파일 다시 반영'을 누르면 다시 채워집니다.</li>
      <li>앱에서 <b>직접 입력한 내용</b>(부동산·기타 자산 정보, 일회성·소득 아님 표시 등) → 다시 입력해야 합니다.</li></ul></div>
    ${S.ui.afterRestore ? `<div class="choose"><p><b>되돌리기 완료 (${fmtTime(S.ui.afterRestore)} 저장본).</b> 다음으로 그 이후의 원본 자료를 다시 반영하세요.</p>
      <div class="row"><button class="primary" id="restore-refill">드라이브 새 파일 다시 반영</button></div>
      <p class="muted small">편한가계부 최신 백업과 뱅샐 ZIP을 다시 읽습니다. 같은 거래는 겹치지 않게 합칩니다. 뱅샐 ZIP 비밀번호를 물을 수 있습니다.</p></div>` : ''}
    <div class="row"><button id="rev-load">${R ? '목록 새로 고침' : '저장 기록 보기'}</button></div>
    ${R?.err ? `<p class="warn small">${esc(R.err)}</p>` : ''}
    ${R?.list ? `<div class="scroll mt-s"><table class="tbl small"><thead><tr><th>저장 시각</th><th class="r">크기</th><th></th></tr></thead><tbody>${R.list.map((v, i) => `<tr><td class="nowrap">${esc(new Date(v.modifiedTime).toLocaleString('ko-KR'))}${i === 0 ? ' <span class="pill">현재</span>' : ''}</td><td class="r">${v.size ? `${(v.size / 1048576).toFixed(2)}MB` : '-'}</td><td>${i === 0 ? '' : `<button class="link" data-rev="${esc(v.id)}">이 시점으로 되돌리기</button>`}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted small">크기가 갑자기 작아진 시점이 있다면 그 직전 저장본이 온전한 내용일 가능성이 높습니다.</p>` : ''}
  </section>`;
}
function bindDriveCard() {
  if (Drive.clientId()) Drive.loadGis().catch(() => {});
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  const cf = $('#cid-form');
  if (cf) cf.onsubmit = (e) => { e.preventDefault(); Drive.setClientId(e.target.cid.value); toast('클라이언트 ID를 저장했습니다.', 'ok'); renderApp(); };
  on('#drv-connect', () => withDrive(() => Sync.connect()));
  on('#drv-sync', () => syncNow());
  on('#drv-save', () => saveNow());
  on('#drv-off', async () => { if (confirm('드라이브 연결을 해제합니다. 드라이브의 파일은 지우지 않습니다. 계속할까요?')) await Sync.disconnect(); });
  on('#drv-take', () => withDrive(async () => { await Sync.adopt(Sync.remote.doc, Sync.remote.modifiedTime); }));
  on('#drv-keep', () => withDrive(() => Sync.overwriteRemote()));
  const pf = $('#drv-pin');
  if (pf) {
    const dsec = mountSecret($('#sec-host-drv'), { type: curLock(), switchable: true });
    pf.onsubmit = async (e) => {
      e.preventDefault();
      const secret = dsec.get();
      if (!secret) return;
      try {
        if (Sync.remote?.restore) await Sync.restoreDoc(Sync.remote.doc, secret);
        else { await Sync.adopt(Sync.remote.doc, Sync.remote.modifiedTime, secret); toast('이 기기의 잠금이 드라이브 파일과 같아졌습니다.', 'ok'); }
      }
      catch { toast('PIN 또는 패턴이 맞지 않습니다.', 'error'); dsec.reset(); }
    };
  }
  on('#rev-load', () => withDrive(async () => {
    try {
      const list = await Drive.revisions(S.profile.drive.fileId);
      S.ui.revs = { list: list.reverse().slice(0, 40) };
    } catch (e) { S.ui.revs = { err: `저장 기록을 읽지 못했습니다: ${e.message}` }; }
    renderApp();
  }));
  const rc = $('#rev-card');
  if (rc) rc.onclick = (e) => {
    const id = e.target.dataset?.rev; if (!id) return;
    withDrive(async () => { await Sync.restoreDoc(await Drive.revisionDoc(S.profile.drive.fileId, id)); });
  };
  on('#restore-refill', () => withDrive(async () => { await checkDriveSources(); S.ui.afterRestore = null; renderApp(); }, { read: true }));
  const gd = $('#go-drive');
  if (gd) gd.onclick = () => { (S.ui.sub ||= {}).data = 'drive'; renderApp(); };
  const vo = $('#view-only');
  vo.onchange = async () => { S.profile.viewOnly = vo.checked; await DB.set(kP(), S.profile); renderApp(); };
}

function viewData(main) {
  const st = S.store;
  const dc = dataCheck(st.transactions);
  const p = S.pendingImport;
  const D = tabShell(main, 'data', '설정', [['import', '① 자료 넣기'], ['drive', '②③ 드라이브 저장·불러오기'], ['manage', '데이터 관리'], ['app', '앱 설정']],
    '① 원본 파일을 읽어 정리 → ② 결과를 드라이브에 자동 저장 → ③ 다른 기기에서 그 결과를 불러오기');
  const empty = !st.transactions.length && !st.snapshots.length && !(st.estate?.props || []).length;
  const firstWarn = !Sync.viewOnly() && (empty && !Sync.connected() || ['needpin', 'choose', 'conflict'].includes(Sync.state))
    ? `<section class="card warn-box"><h2>잠깐, 먼저 확인하세요</h2><p>${Sync.state === 'needpin' ? '드라이브 파일의 PIN 확인이 끝나지 않았습니다. 지금 자료를 넣어도 드라이브에는 저장되지 않습니다.' : ['choose', 'conflict'].includes(Sync.state) ? '이 기기와 드라이브 중 어느 쪽을 남길지 아직 고르지 않았습니다.' : '예전에 쓰던 데이터가 드라이브에 있다면, 자료를 넣기 전에 먼저 드라이브를 연결해 불러오세요.'}</p>
      <div class="row"><button class="primary" id="go-drive">②③ 드라이브 저장·불러오기로 가기</button></div></section>` : '';
  const pn = (k, h) => `<div class="setpane ${D.cur === k ? '' : 'hidden'}">${h}</div>`;
  D.el.innerHTML = pn('import', `
  ${flowGuide('import')}
  ${firstWarn}
  ${ingestCard()}
  <section class="card ${Sync.viewOnly() ? 'hidden' : ''}">
    <h2>자산현황(평가액) 시트 불러오기 <span class="muted small">과거 기록용 · 선택</span></h2>
    <p class="muted">구글시트 자산현황을 <b>파일 → 다운로드 → Microsoft Excel(.xlsx)</b>로 받아 올리세요. A=구분, B=계좌, C=기준원금, D열부터 평가일인 탭(예: 평가액)을 읽습니다. 같은 평가일은 새 값으로 바뀝니다.</p>
    <div class="row"><label class="btn">엑셀 선택<input type="file" id="val-file" accept=".xlsx" hidden></label>
      ${S.pendingVal ? `<select id="val-sheet">${S.pendingVal.sheetNames.map((n) => `<option ${n === S.pendingVal.sheet ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}</div>
    ${S.pendingVal ? (S.pendingVal.ok ? `<ul class="plan"><li>탭 <b>${esc(S.pendingVal.sheet)}</b> · 평가일 ${esc(S.pendingVal.dates.join(', '))}</li><li>${S.pendingVal.records.length}행 (세부 내역 ${S.pendingVal.records.filter((r) => r.detail).length}행 포함)</li></ul>
      <div class="row"><button class="primary" id="val-ok">저장</button><button class="ghost" id="val-cancel">취소</button></div>` : `<p class="neg">${esc(S.pendingVal.error)} 다른 탭을 골라 보세요.</p>`) : ''}
    ${st.valuations.length ? `<p class="muted small">보관 중: 평가일 ${esc([...new Set(st.valuations.map((v) => v.date))].sort().join(', '))} · ${st.valuations.length}행</p>` : ''}
  </section>
`) + pn('drive', `
  ${flowGuide('drive')}
  ${driveCard()}
  ${revisionsCard()}
  <section class="card">
    <h2>파일로 따로 보관 <span class="muted small">선택</span></h2>
    <p class="muted">드라이브와 별도로 지금 상태를 파일 하나로 내려받아 둘 수 있습니다. 드라이브에서 내려받은 ${esc(st.meta.owner)}.json(예전 저장본 포함)도 여기서 복원할 수 있습니다. 복원할 때는 그 파일을 만든 시점의 PIN이 필요합니다.</p>
    <div class="row"><button id="bk-out">백업 파일 내려받기</button><label class="btn">백업 파일로 복원<input type="file" id="bk-in" accept=".json" hidden></label></div>
    <form id="bk-pin" class="hidden inline-form"><div id="sec-host-bk"></div><button class="primary">복원</button></form>
  </section>
`) + pn('manage', `
  ${st.snapshots.length ? accountsCard(snapSummaries().at(-1).sum) : ''}
  <div class="grid2">
    <section class="card">
      <h2>데이터 점검</h2>
      <ul class="facts">
        <li>보관 중인 거래 <b>${nf.format(st.transactions.length)}건</b> · ${dc.months.length ? `${monthLabel(dc.months[0])} ~ ${monthLabel(dc.months.at(-1))}` : '없음'}</li>
        <li>빠진 달 ${dc.gaps.length ? `<b class="warn">${dc.gaps.join(', ')}</b>` : '없음'}</li>
        <li>미분류 지출 ${dc.unclassified.length ? `<b class="warn">${dc.unclassified.length}건 (${won(dc.unclassified.reduce((s, t) => s + t.amount, 0))})</b>` : '없음'}</li>
        <li>소득 아님 표시 ${Object.values(st.flags).filter((f) => f.nonIncome).length}건 · 일회성 표시 ${Object.values(st.flags).filter((f) => f.oneOff).length}건</li>
        <li>가계부 계좌 ${dc.accounts.length}개</li>
        <li>뱅크샐러드 스냅샷 ${st.snapshots.length ? (() => { const e = effectiveSnapshots(st.snapshots); return `<b>${e.list.length}개월</b> (${e.list.map((x) => `${x.month} · 추출 ${esc(fmtDateTime(x.exportedAt).slice(0, 10))}`).join(', ')})${e.fixed.length ? ` <span class="warn">· 기준월이 내보낸 날과 달라 바로잡은 것 ${e.fixed.length}개</span>` : ''}`; })() : '없음'}</li>
        <li>뱅샐 가계부 내역 ${st.bsLedger.length ? (() => { const R = assetHistory().restore; return `<b>${nf.format(st.bsLedger.length)}건</b> · ${esc(st.bsLedger[0].d.slice(0, 10))} ~ ${esc(st.bsLedger.at(-1).d.slice(0, 10))} · 과거 잔액 복원 ${R.ok ? `${R.from} ~ ${R.to}` : `<span class="warn">안 됨 (${esc(R.stop)})</span>`}`; })() : '없음'}</li>
      </ul>
      ${dc.unclassified.length ? `<details><summary>미분류 지출 보기</summary><table class="tbl"><tbody>${dc.unclassified.map((t) => `<tr><td class="nowrap">${t.date.slice(0, 10)}</td><td>${esc(t.description)}</td><td class="r">${won(t.amount)}</td></tr>`).join('')}</tbody></table></details>` : ''}
      <h2 class="mt">불러오기 기록</h2>
      ${st.imports.length ? `<table class="tbl"><thead><tr><th>일시</th><th>파일</th><th>월</th><th class="r">거래</th></tr></thead><tbody>${[...st.imports].reverse().slice(0, 20).map((r) => `<tr><td class="nowrap">${new Date(r.at).toLocaleString('ko-KR')}</td><td title="${esc(r.files.join('\n'))}">${esc(r.files.length > 1 ? `${r.files[0]} 외 ${r.files.length - 1}개` : r.files[0] || '')}</td><td class="nowrap">${esc(r.months.length > 1 ? `${r.months[0]} ~ ${r.months.at(-1)}` : r.months[0] || '')}</td><td class="r">${r.count}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">아직 없습니다.</p>'}
    </section>
    <section class="card">
      <h2>분석 기준 문구 <span class="muted small">저축·투자 이체를 알아보는 단어</span></h2>
      <form id="kw-form" class="kw">
        <label>저축·투자 계좌 (이체 목적지에 이 문구가 있으면 저축 납입으로 봄)<input name="sv" value="${esc(st.settings.savingsKeywords.join(', '))}"></label>
        <label>투자 이체 (계좌·분류·내용에 이 문구가 있으면 투자 흐름에 표시)<input name="iv" value="${esc(st.settings.investKeywords.join(', '))}"></label>
        <button>저장</button>
      </form>
      <h2 class="mt">거래 내역 초기화</h2>
      <div class="row"><button class="danger" id="wipe-tx">거래 내역만 모두 지우기</button></div>
    </section>
  </div>`) + pn('app', `
  <section class="card">
      <h2>화면 테마 <span class="muted small">이 기기에만 적용</span></h2>
      <div class="seg theme-seg" id="theme-seg">${Object.entries(THEMES).map(([k, [ic, l]]) => `<button type="button" data-th="${k}" class="${getTheme() === k ? 'on' : ''}">${ic} ${l}</button>`).join('')}</div>
      <h2 class="mt">잠금 방식 <span class="muted small">지금: ${curLock() === 'pattern' ? '패턴' : 'PIN'}</span></h2>
      <form id="pin-change" class="inline-form lock-change">
        <div id="sec-host-change"></div>
        <button>변경</button>
      </form>
      <p class="muted small">PIN과 패턴 중 골라 쓸 수 있습니다. 바꾸면 데이터를 새 비밀로 다시 암호화합니다. 패턴(3×3)은 PIN 8자리보다 경우의 수가 적어 보안이 약합니다.</p>
      <h2 class="mt">이 기기의 데이터 삭제</h2>
      <p class="muted small">이 기기에 저장된 ${esc(st.meta.owner)} 데이터와 잠금 설정을 지웁니다. 구글드라이브 파일과 다른 사용자는 그대로입니다.</p>
      <div class="row"><button class="danger" id="wipe-all">이 기기에서 ${esc(st.meta.owner)} 데이터 삭제</button></div>
      <p class="muted small">앱 버전 ${APP_VERSION} · 사용자 ${esc(st.meta.owner)} · 저장 ${st.meta.saveCount}회</p>
    </section>`);

  bindDriveCard();
  bindAccountsCard();
  $('#theme-seg').onclick = (e) => { const b = e.target.closest('[data-th]'); if (b) setTheme(b.dataset.th); };
  const loadVal = async (buf, sheet) => {
    const r = await readXlsxRows(buf, sheet ?? '평가액');
    const p = parseValuationSheet(r.rows);
    S.pendingVal = { buf, sheet: r.sheetName, sheetNames: r.sheetNames, ...p };
    renderApp();
  };
  $('#val-file').onchange = async (e) => { try { await loadVal(await e.target.files[0].arrayBuffer()); } catch (err) { toast(err.message || '읽기 실패', 'error'); } };
  if ($('#val-sheet')) $('#val-sheet').onchange = (e) => loadVal(S.pendingVal.buf, e.target.value);
  if ($('#val-cancel')) $('#val-cancel').onclick = () => { S.pendingVal = null; renderApp(); };
  if ($('#val-ok')) $('#val-ok').onclick = async () => {
    const p = S.pendingVal, ds = new Set(p.dates);
    st.valuations = [...st.valuations.filter((v) => !ds.has(v.date)), ...p.records].sort((x, y) => x.date.localeCompare(y.date));
    st.valuationImports.push({ at: new Date().toISOString(), sheet: p.sheet, dates: p.dates, count: p.records.length });
    S.pendingVal = null; await persist();
    toast(`평가일 ${p.dates.length}개, ${p.records.length}행을 저장했습니다.`, 'ok');
    S.view = 'asset'; renderApp();
  };
  $('#kw-form').onsubmit = async (e) => {
    e.preventDefault();
    const split = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
    st.settings.savingsKeywords = split(e.target.sv.value); st.settings.investKeywords = split(e.target.iv.value);
    await persist(); toast('분석 기준을 저장했습니다.', 'ok');
  };
  bindIngest();
  $('#bk-out').onclick = async () => {
    const vault = await encryptJson(S.key, S.salt, st);
    const blob = new Blob([JSON.stringify({ app: 'jasan-app', kind: 'backup', owner: st.meta.owner, exportedAt: new Date().toISOString(), vault })], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `셀프자산관리_백업_${st.meta.owner}_${today()}.json` });
    a.click(); URL.revokeObjectURL(a.href);
  };
  let pendingBackup = null;
  const bkSec = mountSecret($('#sec-host-bk'), { type: curLock(), switchable: true });
  $('#bk-in').onchange = async (e) => {
    try {
      const j = JSON.parse(await e.target.files[0].text());
      if (j.app !== 'jasan-app' || !j.vault) throw new Error();
      pendingBackup = j; $('#bk-pin').classList.remove('hidden'); bkSec.focus();
      toast(`${j.owner}님의 백업 (${new Date(j.exportedAt).toLocaleString('ko-KR')})입니다. 그 시점의 PIN 또는 패턴을 입력하세요.`);
    } catch { toast('셀프자산관리 백업 파일이 아닙니다.', 'error'); }
  };
  $('#bk-pin').onsubmit = async (e) => {
    e.preventDefault();
    const bsec = bkSec.get();
    if (!bsec) return;
    try {
      const data = await decryptJson(await deriveKey(bsec, unb64(pendingBackup.vault.salt)), pendingBackup.vault);
      if (!confirm(`현재 데이터(거래 ${st.transactions.length}건)를 백업 내용(거래 ${data.transactions.length}건)으로 바꿉니다.\n\n백업 이후에 넣거나 고친 내용은 사라집니다. 원본 파일이 있는 자료(가계부·뱅샐)는 다시 반영할 수 있지만, 직접 입력한 내용은 다시 입력해야 합니다. 계속할까요?`)) return;
      data.meta.owner = st.meta.owner;
      S.store = ensureStore(data); await persist();
      toast('백업에서 복원했습니다.', 'ok'); renderApp();
    } catch { toast('PIN·패턴이 맞지 않거나 파일이 손상되었습니다.', 'error'); }
  };
  const chSec = mountSecret($('#sec-host-change'), { type: curLock(), switchable: true, confirm: true, label: '새 PIN', autocomplete: 'new-password' });
  $('#pin-change').onsubmit = async (e) => {
    e.preventDefault();
    const secret = chSec.get();
    if (!secret) return;
    S.salt = crypto.getRandomValues(new Uint8Array(16));
    S.key = await deriveKey(secret, S.salt);
    await persist();
    await setUserLock(lockTypeOf(secret));
    toast(`${lockTypeOf(secret) === 'pattern' ? '패턴' : 'PIN'}으로 바꿨습니다. 이전 백업 파일은 이전 비밀로 복원해야 합니다.`, 'ok');
    renderApp();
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
  checkUpdate();
  setInterval(checkUpdate, 30 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  document.addEventListener('click', (e) => { if (e.target.closest('.app-upd')) location.reload(); });
})();

// 자동 점검(e2e)에서만 내부 상태에 접근: 테스트가 localStorage에 sa-test를 넣었을 때만 연다
try { if (localStorage.getItem('sa-test')) window.__sa = { get S() { return S; }, Sync, persist, renderApp, investMonthly: () => investMonthly(), help: () => HELP }; } catch { /* 저장소 접근 불가 */ }
