# 사용자 추가·전환 점검: 이전 버전(한 명) 데이터 이전 → 사용자 추가 → 전환 → 서로 분리 확인
# 사용: python3 test/users_e2e.py <서버 주소(old.html과 index.html이 있는 곳)> <LaLa 백업 파일> <백업 PIN>
import sys
from playwright.sync_api import sync_playwright
BASE, BACKUP, BPIN = sys.argv[1], sys.argv[2], sys.argv[3]
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(); pg.set_viewport_size({'width': 1280, 'height': 900})
    pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept())
    # 1) 이전 버전에서 DAZZ 사용(데이터 1건: 백업 복원 대신 빈 데이터 + 소득 아님 없음)
    pg.goto(f'{BASE}/old.html')
    pg.select_option('select[name=owner]', 'DAZZ'); pg.fill('input[name=pin]', '1111'); pg.fill('input[name=pin2]', '1111'); pg.click('button[type=submit]')
    pg.wait_for_selector('#bk-out')
    # 2) 새 버전 열기 → DAZZ가 사용자 목록에 있고 기존 PIN으로 열림
    pg.goto(f'{BASE}/index.html'); pg.wait_for_selector('.users')
    print('1) 이전 데이터 이전 — 사용자 목록:', pg.inner_text('.users').replace('\n', ' '))
    pg.fill('input[name=pin]', '1111'); pg.click('#unlock button'); pg.wait_for_selector('.shell')
    print('   DAZZ 기존 PIN으로 열림:', pg.inner_text('.who-chip'))
    # 3) 사용자 전환 → + 사용자 추가 → LaLa
    pg.click('#switch-btn'); pg.wait_for_selector('#add-user'); pg.click('#add-user')
    opts = pg.eval_on_selector_all('select[name=owner] option', 'els => els.map(e => e.textContent)')
    print('2) 추가 화면 선택지(이미 있는 DAZZ 제외):', opts)
    pg.fill('input[name=pin]', '2222'); pg.fill('input[name=pin2]', '2222'); pg.click('#setup button[type=submit]')
    pg.wait_for_selector('#bk-out'); print('   LaLa 생성 후:', pg.inner_text('.who-chip'))
    # 4) LaLa에 샘플 복원
    pg.set_input_files('#bk-in', BACKUP); pg.wait_for_selector('#bk-pin:not(.hidden)')
    pg.fill('#bk-pin input[name=pin]', BPIN); pg.click('#bk-pin button'); pg.wait_for_timeout(2500); pg.click('nav button[data-view=cash]'); pg.click('.subtabs button[data-sub=flow]'); pg.wait_for_selector('.kpis')
    print('3) LaLa 9월 수입:', pg.inner_text('.kpis').split('\n')[1])
    # 5) DAZZ로 전환 → LaLa 데이터 안 보임
    pg.click('#switch-btn'); pg.wait_for_selector('.users')
    pg.locator('.user-chip', has_text='DAZZ').click(); pg.wait_for_selector('#unlock')
    pg.fill('input[name=pin]', '2222'); pg.click('#unlock button'); pg.wait_for_timeout(1500)
    print('4) DAZZ에 LaLa PIN 입력 시 거부:', pg.locator('#unlock').count() == 1)
    pg.fill('input[name=pin]', '1111'); pg.click('#unlock button'); pg.wait_for_selector('.shell')
    pg.click('nav button[data-view=data]'); pg.wait_for_timeout(300)
    print('   DAZZ 거래 건수:', pg.inner_text('.facts').split('\n')[0])
    # 6) 다시 LaLa (마지막 사용자 기억 확인)
    pg.click('#switch-btn'); pg.wait_for_selector('.users')
    print('5) 잠금 화면 선택된 사용자:', pg.inner_text('.user-chip.on'))
    pg.locator('.user-chip', has_text='LaLa').click(); pg.fill('input[name=pin]', '2222'); pg.click('#unlock button'); pg.wait_for_selector('.shell')
    pg.click('nav button[data-view=data]'); pg.wait_for_timeout(300)
    print('   LaLa 거래 건수:', pg.inner_text('.facts').split('\n')[0])
    pg.click('#switch-btn'); pg.wait_for_selector('.users'); pg.screenshot(path='/tmp/users_lock.png')
    b.close()
print('ERRORS:', errors or '없음')
