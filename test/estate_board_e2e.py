# 부동산 '시세 현황판' 점검: 안내문 전체를 붙여 넣어 반영 → 화면 표시 → 새로고침 후 유지(암호화 저장)
# 사용: python3 test/estate_board_e2e.py <서버 주소> <안내문 txt 경로>
import sys
from playwright.sync_api import sync_playwright
BASE, TXT = sys.argv[1], open(sys.argv[2]).read(); errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(); pg.set_viewport_size({'width': 390, 'height': 800})
    pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto(f'{BASE}/index.html'); pg.wait_for_selector('#setup'); pg.select_option('select[name=owner]', 'DAZZ')
    pg.fill('input[name=pin]', '2580'); pg.fill('input[name=pin2]', '2580'); pg.click('button[type=submit]'); pg.wait_for_selector('.shell')
    pg.click('[data-view=estate]'); pg.click('[data-sub=board]'); pg.wait_for_selector('#bd-text')
    pg.fill('#bd-text', TXT); pg.click('#bd-save'); pg.wait_for_selector('.bd')
    t = pg.inner_text('#sub'); assert '보유 부동산 요약' in t and pg.locator('.bd').count() >= 1, t[:200]
    print('1) 반영·표시 OK; 단지 카드', pg.locator('.bd').count(), '개')
    pg.screenshot(path='/tmp/bd.png', full_page=True)
    if len(sys.argv) > 3:
        pg.set_input_files('#bd-file', sys.argv[3]); pg.wait_for_selector('#bd-frame')
        fr = pg.frame_locator('#bd-frame'); fr.locator('.summary .card').first.wait_for()
        pg.wait_for_timeout(1500); h = pg.evaluate("document.getElementById('bd-frame').getBoundingClientRect().height")
        assert h > 1500 and fr.locator('.cta').first.is_hidden(); print('3) HTML 올리기·iframe 표시 OK, 높이', int(h))
        pg.screenshot(path='/tmp/bd2.png')
    pg.click('#lock-btn'); pg.fill('input[name=pin]', '2580'); pg.click('#unlock-go'); pg.wait_for_selector('.shell')
    pg.click('[data-view=estate]'); pg.click('[data-sub=board]'); pg.wait_for_selector('#bd-frame'); print('2) 잠금·해제 후 유지 OK')
    pg.click('#bd-text', force=True) if False else None
    print('오류:', errors or '없음')
