# 구글드라이브 동기화 점검: 가짜 구글 로그인 + 메모리 드라이브로 PC 저장 → 폰 조회 → 갱신 → 충돌 처리를 확인한다.
# 사용: python3 test/drive_e2e.py <엑셀 폴더> <스크린샷 폴더> [포트]
import glob, json, os, re, sys, threading, time
from urllib.parse import urlparse, parse_qs, unquote
from playwright.sync_api import sync_playwright

TX_DIR, OUT = sys.argv[1], sys.argv[2]
PORT = sys.argv[3] if len(sys.argv) > 3 else '8766'
URL = f'http://localhost:{PORT}/index.html'
files = sorted(glob.glob(os.path.join(TX_DIR, '*.xlsx')))
FS, seq = {}, [0]
lock = threading.Lock()
log = []

def now():
    seq[0] += 1
    return time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime()) + f'.{seq[0]:03d}Z'

def handle(route, request):
    u = urlparse(request.url); q = parse_qs(u.query); path = u.path; m = request.method
    with lock:
        def ok(obj, raw=False):
            route.fulfill(status=200, content_type='application/json', body=obj if raw else json.dumps(obj))
        if path == '/drive/v3/about':
            return ok({'user': {'emailAddress': 'lala@example.com'}})
        mm = re.match(r'^/(upload/)?drive/v3/files/?([^/]*)$', path)
        fid = mm.group(2) if mm else ''
        log.append(f'{m} {path} {q.get("uploadType", [""])[0]}')
        if m == 'GET' and not fid:
            qs = unquote(q['q'][0]); name = re.search(r"name='([^']*)'", qs).group(1)
            parent = re.search(r"'([^']*)' in parents", qs)
            hits = [{'id': k, 'modifiedTime': v['modifiedTime']} for k, v in FS.items()
                    if v['name'] == name and not v['trashed'] and (not parent or parent.group(1) in v['parents'])]
            return ok({'files': hits})
        if m == 'POST' and not mm.group(1):
            meta = json.loads(request.post_data); k = f'f{len(FS)+1}'
            FS[k] = {'name': meta['name'], 'parents': [], 'content': None, 'modifiedTime': now(), 'trashed': False}
            return ok({'id': k})
        if m == 'POST' and mm.group(1):
            body = request.post_data
            parts = [p for p in re.split(r'--sa[a-z0-9]+(?:--)?', body) if p.strip()]
            meta = json.loads(parts[0].split('\r\n\r\n', 1)[1]); content = parts[1].split('\r\n\r\n', 1)[1].strip()
            k = f'f{len(FS)+1}'
            FS[k] = {'name': meta['name'], 'parents': meta['parents'], 'content': content, 'modifiedTime': now(), 'trashed': False}
            return ok({'id': k, 'modifiedTime': FS[k]['modifiedTime']})
        if m == 'PATCH':
            FS[fid]['content'] = request.post_data; FS[fid]['modifiedTime'] = now()
            return ok({'id': fid, 'modifiedTime': FS[fid]['modifiedTime']})
        if m == 'GET' and fid:
            if fid not in FS: return route.fulfill(status=404, body='{}')
            if q.get('alt') == ['media']: return ok(FS[fid]['content'], raw=True)
            return ok({'id': fid, 'modifiedTime': FS[fid]['modifiedTime'], 'trashed': FS[fid]['trashed']})
        route.fulfill(status=400, body='{}')

FAKE_GIS = """
localStorage.setItem('sa-client-id', 'test-client.apps.googleusercontent.com');
window.google = { accounts: { oauth2: { initTokenClient: (cfg) => {
  const c = { callback: cfg.callback, requestAccessToken() { setTimeout(() => c.callback({ access_token: 'tok', expires_in: 3600 }), 50); } };
  return c; } } } };
"""
errors = []
def page(ctx, w=1360, h=900):
    p = ctx.new_page(); p.set_viewport_size({'width': w, 'height': h})
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('dialog', lambda d: d.accept())
    p.goto(URL); return p

def kpi(p):
    p.click('nav button[data-view=cash]'); p.click('.subtabs button[data-sub=flow]'); p.wait_for_selector('.kpis')
    return p.inner_text('.kpis').split('\n')[1]

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pc_ctx, ph_ctx = b.new_context(), b.new_context()
    for c in (pc_ctx, ph_ctx):
        c.add_init_script(FAKE_GIS); c.route('https://www.googleapis.com/**', handle)

    # 1) PC: LaLa 설정 → 엑셀 불러오기 → 드라이브 연결
    pc = page(pc_ctx)
    pc.select_option('select[name=owner]', 'LaLa')
    pc.fill('input[name=pin]', '2580'); pc.fill('input[name=pin2]', '2580'); pc.click('button[type=submit]')
    pc.wait_for_selector('#drv-connect'); pc.set_input_files('#file', files); pc.click('#imp-ok'); pc.wait_for_selector('.kpis')
    pc.click('nav button[data-view=data]'); pc.click('.subtabs button[data-sub=drive]'); pc.click('#drv-connect')
    pc.wait_for_selector('.sync.ok')
    print('1) PC 연결:', [v['name'] for v in FS.values()], '| 상태:', pc.inner_text('#sync-line'))

    # 2) PC: 수입 한 건을 소득 아님으로 표시 → 자동 업로드
    before = [v['modifiedTime'] for v in FS.values() if v['name'] == 'LaLa.json'][0]
    pc.click('nav button[data-view=cash]'); pc.click('.subtabs button[data-sub=tx]'); pc.select_option('#f-type', '수입')
    pc.wait_for_timeout(300); pc.locator('tbody input[type=checkbox]').first.check()
    pc.wait_for_selector('.sync.ok'); pc.wait_for_timeout(500)
    after = [v['modifiedTime'] for v in FS.values() if v['name'] == 'LaLa.json'][0]
    print('2) 소득 아님 표시 후 업로드:', before != after, '| 드라이브 내용 암호화:', 'transactions' not in FS[[k for k, v in FS.items() if v['name'] == 'LaLa.json'][0]]['content'])

    # 2-1) 사용자가 드라이브에서 파일을 다른 폴더로 옮김 → 폰 연결 시에도 찾아야 함
    k = [k for k, v in FS.items() if v['name'] == 'LaLa.json'][0]; FS[k]['parents'] = ['user-chosen-folder']
    print('2-1) 파일을 다른 폴더로 옮김:', FS[k]['parents'])

    # 3) 폰: 다른 PIN으로 시작 → 조회 전용 → 연결 → PIN 확인 → 조회
    ph = page(ph_ctx, 390, 844)
    ph.select_option('select[name=owner]', 'LaLa')
    ph.fill('input[name=pin]', '1111'); ph.fill('input[name=pin2]', '1111'); ph.click('button[type=submit]')
    ph.wait_for_selector('#drv-connect'); ph.check('#view-only'); ph.wait_for_timeout(800)
    print('3) 폰 조회 전용 시 불러오기 숨김:', ph.locator('#drop').is_hidden())
    ph.click('#drv-connect'); ph.wait_for_selector('#drv-pin')
    ph.fill('#drv-pin input[name=pin]', '9999'); ph.click('#drv-pin button.primary'); ph.wait_for_timeout(1500)
    print('   틀린 PIN 거부:', ph.locator('#drv-pin').count() == 1)
    ph.fill('#drv-pin input[name=pin]', '2580'); ph.click('#drv-pin button.primary'); ph.wait_for_selector('.sync.ok')
    print('   폰 최근 달 수입:', kpi(ph))
    ph.screenshot(path=f'{OUT}/phone_home.png', full_page=True)

    # 4) 폰 잠금 → PC PIN(2580)으로 열림
    ph.evaluate("document.querySelector('#lock-btn').click()")
    ph.fill('input[name=pin]', '2580'); ph.click('button[type=submit]'); ph.wait_for_selector('.shell')
    print('4) 폰 PIN 통일:', True)

    # 5) PC에서 표시 해제 → 폰에서 동기화 → 반영
    pc.click('nav button[data-view=cash]'); pc.click('.subtabs button[data-sub=tx]'); pc.select_option('#f-type', '수입')
    pc.wait_for_timeout(300); pc.locator('tbody input[type=checkbox]').first.uncheck()
    pc.wait_for_selector('.sync.ok'); pc.wait_for_timeout(500)
    ph.wait_for_selector('#sync-btn'); ph.click('#sync-btn'); ph.wait_for_timeout(1500)
    print('5) PC 변경 후 폰 최근 달 수입:', kpi(ph))

    # 6) 충돌: 드라이브가 바깥에서 바뀐 상태에서 PC가 저장 → 선택 화면 → 이 기기 내용으로 덮어쓰기
    k = [k for k, v in FS.items() if v['name'] == 'LaLa.json'][0]; FS[k]['modifiedTime'] = now()
    pc.locator('tbody input[type=checkbox]').first.check()
    pc.wait_for_selector('.sync.conflict')
    print('6) 충돌 감지:', pc.inner_text('#sync-line'))
    pc.click('#sync-btn'); pc.wait_for_selector('#drv-keep')
    pc.screenshot(path=f'{OUT}/pc_conflict.png', full_page=True)
    pc.click('#drv-keep'); pc.wait_for_selector('.sync.ok')
    print('   덮어쓰기 후:', pc.inner_text('#sync-line'))
    pc.click('nav button[data-view=data]'); pc.wait_for_timeout(300)
    pc.screenshot(path=f'{OUT}/pc_data.png', full_page=True)
    b.close()
print('LaLa.json 파일 수(중복 생성 없어야 1):', sum(1 for v in FS.values() if v['name'] == 'LaLa.json'))
print('ERRORS:', errors or '없음')
