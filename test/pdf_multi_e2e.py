# 사람마다 비밀번호가 다른 증권사 PDF: 하나씩 넣어도 열린 것은 반영 대기, 남은 것은 이어서 질문, 기억한 비밀번호는 파일마다 자동 사용
# 사용: python3 test/pdf_multi_e2e.py <임시 폴더> [포트]   (필요: qpdf, playwright, 앱 빌드를 http.server로 제공 중)
import os, shutil, subprocess, sys
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8801'
HERE = os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
subprocess.run([sys.executable, os.path.join(HERE, 'pdf_fixture.py'), OUT], check=True, stdout=subprocess.DEVNULL)
A = os.path.join(OUT, '시율_키움_2026.pdf'); B = os.path.join(OUT, '시환_키움_2026.pdf')
shutil.copy(os.path.join(OUT, 'kiwoom_b_enc.pdf'), A)
subprocess.run(['qpdf', '--encrypt', 'abc123', 'abc123', '256', '--', os.path.join(OUT, 'kiwoom_b.pdf'), B], check=True)
fail = 0
def check(c, m):
    global fail; print(('ok   ' if c else 'FAIL ') + m); fail += 0 if c else 1
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    p = b.new_context().new_page(); p.set_viewport_size({'width': 1200, 'height': 900})
    errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(f'http://localhost:{PORT}/index.html')
    p.fill('input[name=pin]', '2580'); p.fill('input[name=pin2]', '2580'); p.click('button[type=submit]')
    p.click('.subtabs button[data-sub=import]'); p.wait_for_selector('#drop')
    p.set_input_files('#file', [A, B]); p.wait_for_selector('#pdf-pw', timeout=60000)
    t = p.inner_text('#pdf-pw')
    check('시율 1개' in t and '시환 1개' in t, '1) 비밀번호가 필요한 파일을 사람별로 묶어 보여 줌')
    p.fill('#pdf-pw input[name=pw]', '900101'); p.click('#pdf-pw button.primary'); p.wait_for_selector('#pdf-ok', timeout=60000)
    t = p.inner_text('#pdf-preview')
    check('시환 1개' in t and '시율_키움_2026.pdf' in t and p.locator('#pdf-pw').count() == 1, '2) 첫 비밀번호로 열린 파일은 미리보기에, 남은 파일은 이어서 질문')
    p.fill('#pdf-pw input[name=pw]', 'abc123'); p.click('#pdf-pw button.primary'); p.wait_for_function("!document.querySelector('#pdf-pw')", timeout=60000)
    check(p.locator('#pdf-preview tbody tr').count() == 2, '3) 두 번째 비밀번호로 나머지도 열림(2개 모두 미리보기)')
    p.click('#pdf-ok'); p.wait_for_timeout(1200)
    p.click('nav button[data-view=data]'); p.click('.subtabs button[data-sub=import]'); p.wait_for_selector('#drop')
    check('비밀번호 2개를 기억' in p.inner_text('#ingest'), '4) 열린 비밀번호 2개를 기억')
    p.set_input_files('#file', [A, B]); p.wait_for_selector('#pdf-preview', timeout=60000)
    check(p.locator('#pdf-pw').count() == 0 and p.locator('#pdf-preview tbody tr').count() == 2, '5) 다시 올리면 비밀번호를 묻지 않고 두 파일 모두 자동으로 엶')
    print('errors', errors); fail += 1 if errors else 0
    b.close()
sys.exit(1 if fail else 0)
