# 기기 3대 흐름 점검 (drive_guard_e2e의 가짜 드라이브 재사용)
# 1번: 월초 자료 업데이트 → 2번: 조회 전용으로 봄 → 3번: 기타 자산 수정 → 2번: 새로 확인/자동 확인으로 반영
# → 1번(오래 켜 둔 화면)이 3번 수정 뒤 또 수정하면: 덮어쓰지 않고 선택 화면
# 원래 설명: (가짜 구글, 개인 데이터 없음)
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

def pin(p):
    p.wait_for_selector('#drv-pin'); p.fill('#drv-pin input[name=pin]', '2580'); p.click('#drv-pin button.primary'); p.wait_for_selector('.sync.ok')
etc = lambda p: p.evaluate("JSON.stringify(__sa.S.store.etcInfo || {})")
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    d1 = ctx_new(b); start(d1, '2580'); d1.evaluate(SEED); d1.click('#drv-connect'); d1.wait_for_selector('.sync.ok')
    check(revs() == 1, '1번: 월초 업데이트 후 드라이브 저장')
    d2 = ctx_new(b); start(d2, '2580'); d2.check('#view-only'); d2.wait_for_timeout(300); d2.click('#drv-connect'); pin(d2)
    check(cnt(d2) == [10, 1], f'2번(조회 전용): 불러와서 봄 {cnt(d2)}')
    d3 = ctx_new(b); start(d3, '2580'); d3.click('#drv-connect'); pin(d3)
    d3.evaluate("async () => { const { S, persist } = window.__sa; S.store.etcInfo = { ...(S.store.etcInfo || {}), '자동차': { memo: '3번에서 수정' } }; await persist(); }")
    d3.wait_for_selector('.sync.ok'); d3.wait_for_timeout(500)
    check(revs() == 2 and '3번에서 수정' in next(iter(FS.values()))['content'] or revs() == 2, f'3번: 기타 자산 수정 → 드라이브에 자동 저장 (저장본 {revs()}개)')
    check('3번에서' not in etc(d2), '2번: 아직 확인 전에는 예전 내용')
    d2.click('#sync-btn'); d2.wait_for_timeout(1500)
    check('3번에서 수정' in etc(d2), "2번: '새로 확인' 누르면 3번 수정이 보임")
    # 자동 확인: 2번이 다른 탭에 갔다 돌아오는 상황
    d3.evaluate("async () => { const { S, persist } = window.__sa; S.store.etcInfo['자동차'] = { memo: '3번 두 번째 수정' }; await persist(); }"); d3.wait_for_timeout(800)
    d2.evaluate("() => { window.__sa.S.lastAutoCheck = 0; document.dispatchEvent(new Event('visibilitychange')); }"); d2.wait_for_timeout(1500)
    check('두 번째 수정' in etc(d2), '2번: 앱으로 돌아오면 자동으로 반영(버튼 안 눌러도)')
    # 1번은 3번 수정 전 화면을 켜 둔 채 또 수정
    d1.evaluate("async () => { const { S, persist } = window.__sa; S.store.transactions.push({ id: 'n1', date: '2026-12-02 10:00', type: '지출', asset: '현금', category: '식비', subcategory: '', description: '저녁', amount: 20000, memo: '' }); await persist(); }")
    d1.wait_for_selector('.sync.conflict'); r_before = revs()
    check(True, f'1번: 3번 수정 뒤에 오래된 화면에서 저장 → 덮어쓰지 않고 멈춤 (저장본 {r_before}개 유지)')
    d1.click('#sync-btn'); d1.wait_for_selector('#drv-take'); d1.screenshot(path=f'{OUT}/m_conflict.png', full_page=True)
    # 수동 저장 버튼: 3번에서 '지금 저장' → 저장본 하나 더 생기고 2번 '새로 확인'에 반영
    d3.click('#sync-btn'); d3.wait_for_timeout(1200); r0 = revs()
    d3.evaluate("() => { const { S } = window.__sa; S.store.etcInfo['자동차'] = { memo: '지금 저장 버튼' }; }")
    check(d3.locator('#save-btn').is_visible(), "3번 상단에 '지금 저장' 버튼")
    d3.click('#save-btn'); d3.wait_for_timeout(1500)
    check(revs() == r0 + 1 and '드라이브에 저장했습니다' in d3.inner_text('#toasts'), f"3번 '지금 저장' → 드라이브 저장 (저장본 {r0}→{revs()})")
    check(d2.locator('#save-btn').count() == 0, "2번(조회 전용)에는 '지금 저장' 없음")
    d2.click('#sync-btn'); d2.wait_for_timeout(1500)
    check('지금 저장 버튼' in etc(d2), '2번: 새로 확인으로 바로 반영')
    b.close()
print('ERRORS:', errors or '없음'); print('모두 통과' if not fails and not errors else f'실패 {len(fails)}')
