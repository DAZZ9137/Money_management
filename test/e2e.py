# 실제 브라우저로 첫 설정 → 엑셀 불러오기 → 화면 확인 → 잠금/해제 → 소득 아님 표시를 점검한다.
import glob, sys, os
from playwright.sync_api import sync_playwright

TX_DIR = sys.argv[1]
OUT = sys.argv[2]
PORT = sys.argv[3] if len(sys.argv) > 3 else '8765'
files = sorted(glob.glob(os.path.join(TX_DIR, '*.xlsx')))
errors = []

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1360, 'height': 900})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    pg.goto(f'http://localhost:{PORT}/index.html')
    pg.fill('input[name=pin]', '2580'); pg.fill('input[name=pin2]', '2580')
    pg.click('button[type=submit]')
    pg.wait_for_selector('#drop')
    pg.set_input_files('#file', files)
    pg.wait_for_selector('#imp-ok')
    pg.screenshot(path=f'{OUT}/1_import_preview.png', full_page=True)
    print('PLAN:', pg.inner_text('.plan'))
    pg.click('#imp-ok')
    pg.wait_for_selector('.kpis')
    pg.screenshot(path=f'{OUT}/2_home.png', full_page=True)
    print('KPI:', pg.inner_text('.kpis').replace('\n', ' | '))
    # 소득 아님 표시: 가장 최근 달 수입 중 첫 행
    pg.click('nav button[data-view=cash]'); pg.click('.subtabs button[data-sub=tx]')
    pg.select_option('#f-type', '수입')
    pg.wait_for_timeout(300)
    pg.locator('tbody input[type=checkbox]').first.check()
    pg.wait_for_timeout(500)
    pg.screenshot(path=f'{OUT}/3_tx.png')
    pg.click('nav button[data-view=cash]'); pg.click('.subtabs button[data-sub=spend]')
    pg.wait_for_selector('.hbars')
    pg.locator('.hbar').nth(1).click()
    pg.wait_for_timeout(300)
    pg.click('.pbar [data-pp="all"]')
    pg.wait_for_timeout(300)
    pg.screenshot(path=f'{OUT}/4_spend.png', full_page=True)
    # 잠금 → 해제 후 데이터 유지 확인
    pg.click('#lock-btn')
    pg.fill('input[name=pin]', '1111'); pg.click('button[type=submit]'); pg.wait_for_timeout(1500)
    print('틀린 PIN 후 잠금 유지:', pg.locator('#unlock').count() == 1)
    pg.fill('input[name=pin]', '2580'); pg.click('button[type=submit]')
    pg.wait_for_selector('.shell')
    pg.click('nav button[data-view=cash]'); pg.click('.subtabs button[data-sub=flow]')
    pg.wait_for_selector('.kpis')
    print('해제 후 KPI:', pg.inner_text('.kpis').replace('\n', ' | '))
    pg.click('nav button[data-view=data]')
    pg.wait_for_timeout(300)
    pg.screenshot(path=f'{OUT}/5_data.png', full_page=True)
    # 폰 화면
    m = pg
    m.set_viewport_size({'width': 390, 'height': 844})
    m.goto(f'http://localhost:{PORT}/index.html')
    m.fill('input[name=pin]', '2580'); m.click('button[type=submit]')
    m.wait_for_selector('.shell')
    m.click('nav button[data-view=cash]'); m.click('.subtabs button[data-sub=flow]')
    m.wait_for_selector('.kpis')
    m.screenshot(path=f'{OUT}/6_mobile_home.png', full_page=True)
    b.close()
print('ERRORS:', errors or '없음')
