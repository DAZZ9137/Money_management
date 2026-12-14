# 드라이브에서 편한가계부 최신 백업·뱅크샐러드 ZIP을 찾아 가져오는 흐름 점검 (가짜 구글 + 가짜 파일, 개인 데이터 없음)
# 사용: python3 test/drive_import_e2e.py <스크린샷 폴더> [포트]
import json, os, re, subprocess, sys
from urllib.parse import urlparse, parse_qs, unquote
from playwright.sync_api import sync_playwright

OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8766'
FIX = os.path.join(OUT, 'fixtures')
subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'formats.py'), FIX], check=True, stdout=subprocess.DEVNULL)
subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'pdf_fixture.py'), FIX], check=True, stdout=subprocess.DEVNULL)
FILES = {
    'mm1': {'name': 'MMGP(26-11-29-194753).mmbak', 'mimeType': 'application/vnd.com.realbyteapps.moneymanager', 'modifiedTime': '2026-11-29T10:47:55Z', 'path': os.path.join(FIX, 'MMGP(test).mmbak')},
    'bs1': {'name': '홍길동_2025-01-01~2025-12-31.zip', 'mimeType': 'application/zip', 'modifiedTime': '2026-11-29T10:40:00Z', 'path': os.path.join(FIX, 'bs.zip')},
}
seen = []
def handle(route, request):
    u = urlparse(request.url); q = parse_qs(u.query); path = u.path
    if path == '/drive/v3/about': return route.fulfill(status=200, content_type='application/json', body=json.dumps({'user': {'emailAddress': 'dazz@example.com'}}))
    m = re.match(r'^/drive/v3/files/?([^/]*)$', path)
    if m and not m.group(1):
        qs = unquote(q['q'][0]); seen.append(qs)
        if 'google-apps.folder' in qs: return route.fulfill(status=200, content_type='application/json', body=json.dumps({'files': [{'id': 'fold-app'}]}))
        hits = [dict(id=k, name=v['name'], mimeType=v['mimeType'], modifiedTime=v['modifiedTime'], parents=v.get('parents', ['fold-mm'])) for k, v in FILES.items()
                if ('moneymanager' in qs and k.startswith('mm')) or ('zip' in qs and k.startswith('bs'))
                or ('application/pdf' in qs and k.startswith('pdf') and any(f"'{pp}' in parents" in qs for pp in v['parents']))]
        return route.fulfill(status=200, content_type='application/json', body=json.dumps({'files': hits}))
    if m and q.get('alt') == ['media']:
        return route.fulfill(status=200, content_type='application/octet-stream', body=open(FILES[m.group(1)]['path'], 'rb').read())
    route.fulfill(status=400, body='{}')

FAKE_GIS = """
localStorage.setItem('sa-client-id', 'test-client.apps.googleusercontent.com');
window.__scopes = [];
window.google = { accounts: { oauth2: { initTokenClient: (cfg) => {
  const c = { callback: cfg.callback, requestAccessToken(opt) { window.__scopes.push(opt.scope || cfg.scope); setTimeout(() => c.callback({ access_token: 'tok', expires_in: 3600, scope: opt.scope || cfg.scope }), 50); } };
  return c; } } } };
"""
errors = []
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(); ctx.add_init_script(FAKE_GIS); ctx.route('https://www.googleapis.com/**', handle)
    p = ctx.new_page(); p.set_viewport_size({'width': 1360, 'height': 900})
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(f'http://localhost:{PORT}/index.html')
    p.fill('input[name=pin]', '2580'); p.fill('input[name=pin2]', '2580'); p.click('button[type=submit]')
    p.click('.subtabs button[data-sub=import]'); p.wait_for_selector('#mm-drive'); p.click('#mm-drive'); p.wait_for_selector('#imp-ok')
    print('1) 편한가계부 백업:', p.inner_text('.preview .tbl tbody').replace('\n', ' | '))
    print('   요청 권한에 읽기 포함:', 'drive.readonly' in p.evaluate('window.__scopes.join(" ")'))
    p.click('#imp-ok'); p.wait_for_selector('.kpis')
    p.click('nav button[data-view=data]'); p.click('#bs-drive'); p.wait_for_selector('#bs-pw')
    p.fill('#bs-pw input[name=pw]', '4321'); p.check('#bs-pw input[name=keep]'); p.click('#bs-pw button.primary')
    p.wait_for_selector('#bs-ok'); print('2) 뱅샐 미리보기:', p.inner_text('#ingest .plan').split('\n')[1])
    p.click('#bs-ok'); p.wait_for_selector('#nw-mode')
    print('3) 순자산:', p.inner_text('.kpi.hero').split('\n')[1])
    p.click('nav button[data-view=data]'); p.click('#bs-drive'); p.wait_for_selector('#bs-ok')
    print('4) 기억한 비밀번호로 바로 열림: True')
    p.click('#bs-cancel'); p.wait_for_selector('#src-check')
    p.click('#src-check'); p.wait_for_timeout(800)
    print('5) 새 파일 없을 때:', p.inner_text('#toasts'))
    FILES['mm1']['modifiedTime'] = '2026-12-31T10:00:00Z'; FILES['bs1']['modifiedTime'] = '2026-12-31T10:00:00Z'
    p.click('#src-check'); p.wait_for_timeout(1500)
    print('6) 새 백업·ZIP 자동 반영:', p.inner_text('#toasts').split('\n')[-1])
    # 증권사 PDF: 셀프자산관리 폴더에 비밀번호 걸린 명세서 → 버튼으로 가져오기(비밀번호 입력·기억) → 자동 반영
    FILES['pdf1'] = {'name': '잔고및거래명세서_202601.pdf', 'mimeType': 'application/pdf', 'modifiedTime': '2026-12-31T11:00:00Z', 'path': os.path.join(FIX, 'kiwoom_b_enc.pdf'), 'parents': ['fold-app']}
    FILES['pdf9'] = {'name': '다른폴더.pdf', 'mimeType': 'application/pdf', 'modifiedTime': '2026-12-31T11:00:00Z', 'path': os.path.join(FIX, 'kiwoom_b.pdf'), 'parents': ['elsewhere']}
    p.click('#pdf-drive'); p.wait_for_selector('#pdf-pw', timeout=60000)
    print('7) PDF 비밀번호 요청:', p.inner_text('#pdf-pw label').split('\n')[0])
    p.fill('#pdf-pw input[name=pw]', '900101'); p.click('#pdf-pw button.primary'); p.wait_for_selector('#pdf-ok', timeout=60000)
    print('   미리보기:', p.inner_text('#pdf-preview tbody').replace('\n', ' | ')[:160])
    print('   다른 폴더 PDF는 안 봄:', '다른폴더' not in p.inner_text('#pdf-preview'))
    p.click('#pdf-ok'); p.wait_for_selector('#br-acct')
    print('8) 증권사 실적:', p.inner_text('.kpis').split('\n')[1], '/', p.inner_text('.kpis').split('\n')[10])
    FILES['pdf1']['modifiedTime'] = '2027-01-05T09:00:00Z'
    p.click('nav button[data-view=data]'); p.click('#src-check'); p.wait_for_timeout(3000)
    print('9) 기억한 비밀번호로 자동 반영:', p.inner_text('#toasts').split('\n')[-1])
    p.screenshot(path=f'{OUT}/drive_import.png', full_page=True)
    # 10) 투자 요약: 평가 기록이 한 시점뿐이어도 '확인된 입금'과 잠정 손익을 보여 준다
    p.click('nav button[data-view=invest]'); p.wait_for_selector('.subtabs'); p.click('.subtabs button[data-sub=perf]'); p.wait_for_selector('.kpis')
    k = [re.sub(r'\s+', ' ', x) for x in p.locator('#inv-bs .kpis .kpi').all_inner_texts()] or ['(뱅샐 기간 분석 카드 없음)']
    print('10) 투자 요약 카드:'); [print('   ', x[:150]) for x in k]
    print('   ', 'OK: 총투자자산 변화가 미확보로만 끝나지 않음' if not k[0].startswith('총투자자산 변화 미확보') else 'FAIL: 첫 카드가 미확보')
    # 11) 드라이브 자료 전부 다시 불러오기: 이미 반영한 파일도 처음부터 다시 읽고 오류 없이 끝난다
    p.on('dialog', lambda d: d.accept())
    p.click('nav button[data-view=data]'); p.click('.subtabs button[data-sub=import]') if p.locator('.subtabs button[data-sub=import]').count() else None
    p.wait_for_selector('#src-all'); p.click('#src-all'); p.wait_for_timeout(4000)
    print('11) 전부 다시 불러오기:', p.inner_text('#toasts').split('\n')[-1])
    b.close()
print('ERRORS:', errors or '없음')
