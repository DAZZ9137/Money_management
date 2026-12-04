// 구글드라이브 연동 — 브라우저 전용(서버 없음). 기본 권한은 drive.file: 이 앱이 만든 파일만 보고 쓴다.
// 편한가계부 백업·뱅샐 파일을 드라이브에서 바로 읽을 때만 drive.readonly(읽기 전용)를 추가로 요청한다.
// 드라이브에는 PIN으로 암호화된 파일만 올라간다(구글도 내용을 읽을 수 없음).

const GOOGLE_CLIENT_ID = '127160618507-tncstoaet05p0bs9cb57a6arfpqgkr8v.apps.googleusercontent.com'; // 셀프자산관리 웹 클라이언트 (승인된 원본: https://dazz9137.github.io)
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_READ_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const DRIVE_FOLDER = '셀프자산관리';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

const Drive = {
  token: null, exp: 0, client: null, user: '', hint: null, scopes: '',

  useUser(id, hint) { this.forget(); this.user = id; this.hint = hint || null; },
  forget() { this.token = null; this.exp = 0; this.scopes = ''; },
  tokenKey() { return `sa-drive-token:${this.user}`; },

  clientId() {
    try { return GOOGLE_CLIENT_ID || localStorage.getItem('sa-client-id') || ''; } catch { return GOOGLE_CLIENT_ID; }
  },
  setClientId(v) { try { localStorage.setItem('sa-client-id', v.trim()); } catch {} this.client = null; },

  restoreToken() {
    try {
      const t = JSON.parse(sessionStorage.getItem(this.tokenKey()) || 'null');
      if (t && t.exp > Date.now() + 60000) { this.token = t.token; this.exp = t.exp; this.scopes = t.scopes || ''; }
    } catch {}
  },
  hasToken() { return !!this.token && this.exp > Date.now() + 60000; },
  canRead() { return this.hasToken() && this.scopes.includes(DRIVE_READ_SCOPE); },
  dropToken() { this.forget(); try { sessionStorage.removeItem(this.tokenKey()); } catch {} },

  loadGis() {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    if (this._loading) return this._loading;
    this._loading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => res();
      s.onerror = () => { this._loading = null; rej(new Error('구글 로그인 모듈을 불러오지 못했습니다. 인터넷 연결을 확인하세요.')); };
      document.head.append(s);
    });
    return this._loading;
  },

  /** 반드시 버튼 클릭 처리 안에서 호출(팝업 차단 방지). */
  requestToken({ consent = false, choose = false, read = false } = {}) {
    return new Promise((resolve, reject) => {
      const id = this.clientId();
      if (!id) return reject(new Error('구글 OAuth 클라이언트 ID가 설정되지 않았습니다.'));
      if (!window.google?.accounts?.oauth2) return reject(new Error('구글 로그인 모듈을 준비 중입니다. 잠시 후 다시 눌러 주세요.'));
      if (!this.client) {
        this.client = google.accounts.oauth2.initTokenClient({ client_id: id, scope: DRIVE_SCOPE, callback: () => {} });
      }
      this.client.callback = (r) => {
        if (r.error) return reject(new Error(r.error === 'access_denied' ? '구글 드라이브 접근을 허용하지 않았습니다.' : `구글 로그인 실패: ${r.error}`));
        if (read && !String(r.scope || '').includes(DRIVE_READ_SCOPE)) return reject(new Error('드라이브 파일 읽기 권한을 허용하지 않았습니다. 체크 상자를 선택해 허용해 주세요.'));
        this.token = r.access_token;
        this.exp = Date.now() + (Number(r.expires_in) || 3600) * 1000;
        this.scopes = String(r.scope || (read ? `${DRIVE_SCOPE} ${DRIVE_READ_SCOPE}` : DRIVE_SCOPE));
        try { sessionStorage.setItem(this.tokenKey(), JSON.stringify({ token: this.token, exp: this.exp, scopes: this.scopes })); } catch {}
        resolve();
      };
      this.client.error_callback = (e) => reject(new Error(e?.type === 'popup_closed' ? '로그인 창이 닫혔습니다.' : '구글 로그인 창을 열지 못했습니다. 팝업 차단을 확인하세요.'));
      // 처음 연결은 계정 선택 창을 띄우고, 이후에는 그 사람의 계정을 힌트로 넘겨 다른 사람 계정으로 잘못 로그인되지 않게 한다
      const opt = { prompt: consent ? 'consent' : choose || !this.hint ? 'select_account' : '' };
      if (read) { opt.scope = `${DRIVE_SCOPE} ${DRIVE_READ_SCOPE}`; opt.include_granted_scopes = true; }
      if (this.hint && !choose) opt.login_hint = this.hint;
      this.client.requestAccessToken(opt);
    });
  },

  async api(url, opt = {}) {
    if (!this.hasToken()) { const e = new Error('구글 로그인이 필요합니다.'); e.code = 'auth'; throw e; }
    const r = await fetch(url, { ...opt, headers: { Authorization: `Bearer ${this.token}`, ...(opt.headers || {}) } });
    if (r.status === 401) { this.dropToken(); const e = new Error('구글 로그인이 만료되었습니다.'); e.code = 'auth'; throw e; }
    if (r.status === 404) { const e = new Error('드라이브에서 파일을 찾지 못했습니다.'); e.code = 'notfound'; throw e; }
    if (!r.ok) throw new Error(`드라이브 오류 (${r.status})`);
    return r;
  },
  q(s) { return encodeURIComponent(s); },

  async ensureFolder() {
    const q = `name='${DRIVE_FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
    const j = await (await this.api(`${API}/files?q=${this.q(q)}&fields=files(id)&spaces=drive`)).json();
    if (j.files?.length) return j.files[0].id;
    const r = await this.api(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: DRIVE_FOLDER, mimeType: 'application/vnd.google-apps.folder' }) });
    return (await r.json()).id;
  },
  /** 이 앱이 만든 파일 중 이름이 같은 것을 드라이브 어디에서든 찾는다(폴더·파일을 옮겨도 찾음). 여러 개면 가장 최근 것. */
  async findFile(name) {
    const q = `name='${name.replace(/'/g, "\\'")}' and trashed=false`;
    const j = await (await this.api(`${API}/files?q=${this.q(q)}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&spaces=drive`)).json();
    return j.files?.[0] || null;
  },
  /** (읽기 권한) 조건에 맞는 파일 중 가장 최근 것들 */
  async search(q, filter = () => true) {
    const j = await (await this.api(`${API}/files?q=${this.q(`(${q}) and trashed=false`)}&fields=files(id,name,modifiedTime,size,parents,mimeType)&orderBy=modifiedTime desc&pageSize=30&spaces=drive`)).json();
    return (j.files || []).filter(filter);
  },
  async latestMoneyManagerBackup() {
    const list = await this.search("mimeType='application/vnd.com.realbyteapps.moneymanager' or name contains 'mmbak' or name contains 'MMGP'", (f) => /\.mmbak$/i.test(f.name));
    return list[0] || null;
  },
  /** (읽기 권한) 뱅샐 내보내기 ZIP 전체(최근 저장 순). 과거 연도 파일도 포함 */
  async allBanksalad() {
    return this.search("mimeType='application/zip' or mimeType='application/x-zip-compressed' or name contains '뱅크샐러드'",
      (f) => /\.zip$/i.test(f.name) && (/\d{4}-\d{2}-\d{2}.*\d{4}-\d{2}-\d{2}/.test(f.name) || f.name.includes('뱅크샐러드')));
  },
  async latestBanksalad() { return (await this.allBanksalad())[0] || null; },
  /** (읽기 권한) 증권사 거래내역 PDF: 셀프자산관리 폴더와 편한가계부 백업·뱅샐 ZIP이 있는 폴더의 PDF만 찾는다(드라이브 전체 PDF는 보지 않음) */
  async brokerPdfs() {
    const parents = new Set();
    try { parents.add(await this.ensureFolder()); } catch { /* 폴더 확인 실패는 무시 */ }
    for (const f of [await this.latestMoneyManagerBackup().catch(() => null), await this.latestBanksalad().catch(() => null)]) for (const p of f?.parents || []) parents.add(p);
    if (!parents.size) return [];
    const q = `mimeType='application/pdf' and (${[...parents].map((p) => `'${p}' in parents`).join(' or ')})`;
    return this.search(q);
  },
  async bytes(id) { return (await this.api(`${API}/files/${id}?alt=media`)).arrayBuffer(); },
  async email() { return (await (await this.api(`${API}/about?fields=user(emailAddress)`)).json()).user?.emailAddress || ''; },
  async meta(id) { return (await this.api(`${API}/files/${id}?fields=id,modifiedTime,trashed`)).json(); },
  async download(id) { return (await this.api(`${API}/files/${id}?alt=media`)).json(); },
  async create(folderId, name, obj) {
    const boundary = 'sa' + Math.random().toString(36).slice(2);
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folderId], mimeType: 'application/json' })}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(obj)}\r\n--${boundary}--`;
    const r = await this.api(`${UPLOAD}/files?uploadType=multipart&fields=id,modifiedTime`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
    return r.json();
  },
  /** 이 앱이 만든 파일의 저장 기록(오래된 것부터) */
  async revisions(id) { return ((await (await this.api(`${API}/files/${id}/revisions?fields=revisions(id,modifiedTime,size)&pageSize=200`)).json()).revisions || []).map((v) => ({ ...v, size: Number(v.size) || 0 })); },
  async revisionDoc(id, rev) { return (await this.api(`${API}/files/${id}/revisions/${rev}?alt=media`)).json(); },
  async update(id, obj) {
    const r = await this.api(`${UPLOAD}/files/${id}?uploadType=media&fields=id,modifiedTime`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
    return r.json();
  },
};
