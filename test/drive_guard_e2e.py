# 드라이브 덮어쓰기 사고 방지 점검 (가짜 구글, 개인 데이터 없음)
# 1) PC: 자료 + 부동산 입력 → 드라이브 저장  2) 새 브라우저(새 PIN): 연결 → PIN 확인 전 자료를 넣어도 드라이브는 그대로
# 3) 예전 PIN 확인 → 불러오기  4) 자료가 줄어든 채 저장하려 하면 멈추고 선택  5) 저장 기록에서 예전 시점으로 되돌리기
# 사용: python3 test/drive_guard_e2e.py <스크린샷 폴더> [포트]
import datetime, json, re, sys, threading
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8766'
URL = f'http://localhost:{PORT}/index.html'
FS, lock, errors, fails = {}, threading.Lock(), [], []
tick = [0]
def now():
    tick[0] += 1
    return (datetime.datetime(2026, 12, 4, 0, 0, 0) + datetime.timedelta(seconds=tick[0])).strftime('%Y-%m-%dT%H:%M:%S.000Z')
def save(k, content):
    t = now(); FS[k]['content'] = content; FS[k]['modifiedTime'] = t
    FS[k]['revs'].append({'id': f'r{len(FS[k]["revs"]) + 1}', 'modifiedTime': t, 'size': str(len(content)), 'content': content})

def handle(route, request):
    u = urlparse(request.url); q = parse_qs(u.query); path = u.path; m = request.method
    with lock:
        ok = lambda obj, raw=False: route.fulfill(status=200, content_type='application/json', body=obj if raw else json.dumps(obj))
        if path == '/drive/v3/about': return ok({'user': {'emailAddress': 'me@example.com'}})
        rv = re.match(r'^/drive/v3/files/([^/]+)/revisions/?([^/]*)$', path)
        if rv:
            f = FS[rv.group(1)]
            if not rv.group(2): return ok({'revisions': [{k: v for k, v in r.items() if k != 'content'} for r in f['revs']]})
            return ok(next(r['content'] for r in f['revs'] if r['id'] == rv.group(2)), raw=True)
        mm = re.match(r'^/(upload/)?drive/v3/files/?([^/]*)$', path); fid = mm.group(2) if mm else ''
        if m == 'GET' and not fid:
            qs = q['q'][0]; nm = re.search(r"name='([^']*)'", qs)
            if 'folder' in qs: return ok({'files': [{'id': 'folder1'}]})
            return ok({'files': [{'id': k, 'modifiedTime': v['modifiedTime']} for k, v in FS.items() if nm and v['name'] == nm.group(1)]})
        if m == 'POST' and mm.group(1):
            parts = [p for p in re.split(r'--sa[a-z0-9]+(?:--)?', request.post_data) if p.strip()]
            meta = json.loads(parts[0].split('\r\n\r\n', 1)[1]); content = parts[1].split('\r\n\r\n', 1)[1].strip()
            k = f'f{len(FS) + 1}'; FS[k] = {'name': meta['name'], 'revs': []}; save(k, content)
            return ok({'id': k, 'modifiedTime': FS[k]['modifiedTime']})
        if m == 'PATCH':
            save(fid, request.post_data); return ok({'id': fid, 'modifiedTime': FS[fid]['modifiedTime']})
        if m == 'GET' and fid:
            if q.get('alt') == ['media']: return ok(FS[fid]['content'], raw=True)
            return ok({'id': fid, 'modifiedTime': FS[fid]['modifiedTime'], 'trashed': False})
        route.fulfill(status=400, body='{}')

FAKE_GIS = """
localStorage.setItem('sa-client-id', 'test.apps.googleusercontent.com'); localStorage.setItem('sa-test', '1');
window.google = { accounts: { oauth2: { initTokenClient: (cfg) => { const c = { callback: cfg.callback, requestAccessToken() { setTimeout(() => c.callback({ access_token: 'tok', expires_in: 3600 }), 30); } }; return c; } } } };
"""
def check(cond, msg): print(('ok   ' if cond else 'FAIL ') + msg); (None if cond else fails.append(msg))
def ctx_new(b):
    c = b.new_context(); c.add_init_script(FAKE_GIS)
    c.route(re.compile(r'https://(www\.)?googleapis\.com/.*'), handle); c.route(re.compile(r'https://accounts\.google\.com/.*'), lambda r, q: r.fulfill(status=200, body=''))
    p = c.new_page(); p.set_viewport_size({'width': 1360, 'height': 900})
    p.on('pageerror', lambda e: errors.append(str(e))); p.on('dialog', lambda d: d.accept()); p.goto(URL); return p
def start(p, pin):
    p.fill('input[name=pin]', pin); p.fill('input[name=pin2]', pin); p.click('button[type=submit]'); p.wait_for_selector('.shell')
SEED = """async () => { const { S, persist } = window.__sa;
  S.store.transactions = Array.from({ length: 10 }, (_, i) => ({ id: 't' + i, date: '2026-11-' + String(i + 1).padStart(2, '0') + ' 12:00', type: '지출', asset: '현금', category: '식비', subcategory: '', description: '점심', amount: 10000, memo: '' }));
  S.store.estate = { props: [], events: [], ...(S.store.estate || {}) }; S.store.estate.props = [{ id: 'p1', name: '우리집', role: '보유' }];
  await persist();
}"""
cnt = lambda p: p.evaluate("[__sa.S.store.transactions.length, (__sa.S.store.estate?.props || []).length]")
revs = lambda: len(next(iter(FS.values()))['revs'])

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    # 1) PC
    pc = ctx_new(b); start(pc, '2580')
    check(pc.locator('#drv-connect').is_visible(), '1) 새 사용자는 드라이브 탭에서 시작')
    check(pc.locator('.setpane:not(.hidden) .flow3 li').count() == 3, '   ①②③ 흐름 안내 표시')
    pc.evaluate(SEED); pc.click('#drv-connect'); pc.wait_for_selector('.sync.ok')
    check(revs() == 1, f'   드라이브에 저장됨 (저장본 {revs()}개)')
    pc.screenshot(path=f'{OUT}/g1_pc_drive.png', full_page=True)
    # 2) 새 브라우저, 새 PIN
    nb = ctx_new(b); start(nb, '1111'); nb.click('#drv-connect'); nb.wait_for_selector('#drv-pin')
    nb.evaluate("async () => { const { S, persist, Sync, renderApp } = window.__sa; S.store.transactions = [{ id: 'x', date: '2026-12-01 09:00', type: '지출', asset: '현금', category: '식비', subcategory: '', description: '커피', amount: 5000, memo: '' }]; await persist(); }")
    nb.wait_for_timeout(800)
    check(revs() == 1, '2) PIN 확인 전에 자료를 넣어도 드라이브를 덮어쓰지 않음')
    nb.click('.subtabs button[data-sub=import]')
    check(nb.locator('#go-drive').is_visible(), '   자료 넣기 화면에 "먼저 확인" 안내')
    nb.screenshot(path=f'{OUT}/g2_import_warn.png', full_page=True)
    nb.click('#go-drive'); nb.fill('#drv-pin input[name=pin]', '2580'); nb.click('#drv-pin button.primary'); nb.wait_for_selector('.sync.ok')
    check(cnt(nb) == [10, 1], f'3) 예전 PIN으로 불러옴: 거래·부동산 {cnt(nb)}')
    # 4) 자료가 줄어든 채 저장 → 멈춤
    nb.evaluate("async () => { const { S, persist, Sync, renderApp } = window.__sa; S.store.estate.props = []; await persist(); }"); nb.wait_for_selector('.sync.conflict')
    check(revs() == 1, '4) 부동산이 사라진 채 저장하려 하면 멈춤')
    nb.click('#sync-btn'); nb.wait_for_selector('#drv-take')
    nb.screenshot(path=f'{OUT}/g4_conflict.png', full_page=True)
    nb.click('#drv-take'); nb.wait_for_selector('.sync.ok')
    check(cnt(nb) == [10, 1], f'   드라이브 내용 불러오기로 복구: {cnt(nb)}')
    # 5) 강제로 빈 내용 저장 → 저장 기록에서 되돌리기
    nb.evaluate("async () => { const { S, persist, Sync, renderApp } = window.__sa; S.store.transactions = []; S.store.estate.props = []; await persist(); await Sync.push({ force: true }); renderApp(); }")
    nb.wait_for_selector('.sync.ok'); check(cnt(nb) == [0, 0], '5) 빈 내용으로 덮어쓴 상황 재현')
    nb.click('nav button[data-view=data]'); nb.click('.subtabs button[data-sub=drive]'); nb.click('#rev-load'); nb.wait_for_selector('[data-rev]')
    nb.screenshot(path=f'{OUT}/g5_revisions.png', full_page=True)
    nb.locator('[data-rev]').first.click(); nb.wait_for_timeout(1500)
    check(cnt(nb) == [10, 1], f'   저장 기록에서 되돌림: {cnt(nb)}')
    check(json.loads(next(iter(FS.values()))['content']).get('counts', {}).get('tx') == 10, '   되돌린 내용이 드라이브에도 저장됨')
    # 6) 또 다른 새 브라우저(PIN 3333): 연결 후 PIN 확인 대신 저장 기록에서 바로 예전 저장본 되돌리기(예전 PIN 2580 입력)
    c3 = ctx_new(b); start(c3, '3333'); c3.click('#drv-connect'); c3.wait_for_selector('#drv-pin')
    c3.click('#rev-load'); c3.wait_for_selector('[data-rev]'); c3.locator('[data-rev]').nth(1).click(); c3.wait_for_timeout(800)
    check('저장본을 만들 때의 PIN' in c3.inner_text('#drive-card'), '6) 다른 PIN으로 만든 저장본은 그때 PIN을 물음')
    c3.fill('#drv-pin input[name=pin]', '2580'); c3.click('#drv-pin button.primary'); c3.wait_for_selector('.sync.ok')
    check(cnt(c3) == [10, 1], f'   예전 PIN으로 저장본 되돌림: {cnt(c3)}')
    c3.evaluate("document.querySelector('#lock-btn').click()"); c3.fill('input[name=pin]', '3333'); c3.click('button[type=submit]'); c3.wait_for_selector('.shell')
    check(cnt(c3) == [10, 1], '   이 기기 PIN(3333)은 그대로 유지')
    b.close()
print('ERRORS:', errors or '없음'); print('모두 통과' if not fails and not errors else f'실패 {len(fails)}')
