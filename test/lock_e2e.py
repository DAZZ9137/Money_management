# 잠금 방식(PIN·패턴) 점검: 패턴으로 시작 → 잠금 → 패턴 해제 → 틀린 패턴 → 설정에서 PIN으로 변경 → 다시 패턴으로 변경 → 당겨서 새로고침이 잠기지 않음
# 사용: python3 test/lock_e2e.py <서버 주소>
import sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; errors = []
def draw(pg, nodes):
    box = pg.locator('.pat-svg').bounding_box()
    pt = lambda i: (box['x'] + box['width'] * (30 + (i % 3) * 70) / 200, box['y'] + box['height'] * (30 + (i // 3) * 70) / 200)
    x, y = pt(nodes[0]); pg.mouse.move(x, y); pg.mouse.down()
    for i in nodes[1:]:
        x, y = pt(i); pg.mouse.move(x, y, steps=6)
    pg.mouse.up(); pg.wait_for_timeout(600)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(); pg.set_viewport_size({'width': 390, 'height': 800})
    pg.on('pageerror', lambda e: errors.append(str(e) + ' | ' + str(getattr(e, 'stack', ''))[:600])); pg.on('dialog', lambda d: d.accept())
    pg.goto(f'{BASE}/index.html'); pg.wait_for_selector('#setup')
    pg.select_option('select[name=owner]', 'DAZZ')
    pg.click('.secret-seg [data-t=pattern]'); pg.wait_for_selector('.pat-svg')
    draw(pg, [0, 1, 2, 5]); draw(pg, [0, 1, 2, 5])           # 두 번 같게
    assert '✓' in pg.inner_text('.pat-msg'), pg.inner_text('.pat-msg')
    pg.click('button[type=submit]'); pg.wait_for_selector('.shell')
    print('1) 패턴으로 시작 OK')
    pg.click('#lock-btn'); pg.wait_for_selector('.pat-svg')
    assert pg.is_hidden('#unlock-go'); print('2) 잠금 후 패턴판 표시, 열기 버튼 숨김 OK')
    draw(pg, [0, 4, 8, 7])                                   # 틀린 패턴
    pg.wait_for_selector('.toast.error'); assert pg.locator('.shell').count() == 0
    print('3) 틀린 패턴 거부 OK:', pg.inner_text('.toast.error'))
    draw(pg, [0, 2, 5, 8])                                   # 0→2는 1을 지나므로 [0,1,2,5,8]이 아님(다른 패턴) → 거부
    pg.wait_for_timeout(300)
    draw(pg, [0, 2, 5])                                      # 0→2 사이 1이 자동 포함 = 0125 → 성공
    pg.wait_for_selector('.shell'); print('4) 건너뛴 점 자동 포함(0→2→5 = 0,1,2,5)으로 열림 OK')
    # 설정에서 PIN으로 변경
    pg.click('[data-view=data]'); pg.click('[data-sub=app]'); pg.wait_for_selector('#pin-change')
    pg.click('#pin-change .secret-seg [data-t=pin]')
    pg.fill('#pin-change input[name=pin]', '2580'); pg.fill('#pin-change input[name=pin2]', '2580'); pg.click('#pin-change > button')
    pg.wait_for_selector('.toast.ok'); pg.click('#lock-btn'); pg.wait_for_selector('#unlock input[name=pin]')
    pg.fill('input[name=pin]', '2580'); pg.click('#unlock-go'); pg.wait_for_selector('.shell'); print('5) PIN으로 변경 후 PIN 열림 OK')
    # 다시 패턴으로 변경
    pg.click('[data-view=data]'); pg.click('[data-sub=app]'); pg.wait_for_selector('#pin-change')
    pg.click('#pin-change .secret-seg [data-t=pattern]'); pg.wait_for_selector('#pin-change .pat-svg')
    draw(pg, [6, 7, 8, 5]); draw(pg, [6, 7, 8, 5]); pg.click('#pin-change > button'); pg.wait_for_selector('.toast.ok')
    pg.click('#lock-btn'); pg.wait_for_selector('.pat-svg'); draw(pg, [6, 7, 8, 5]); pg.wait_for_selector('.shell'); print('6) 패턴으로 재변경 후 열림 OK')
    # 위에서 아래로 당기기: 잠기지 않고 화면 유지
    pg.evaluate("""() => { const t = (type, y) => document.dispatchEvent(new TouchEvent(type, {touches: type==='touchend'?[]:[new Touch({identifier:1, target:document.body, clientX:100, clientY:y})], bubbles:true})); t('touchstart',100); t('touchmove',150); t('touchmove',260); t('touchend',260); }""")
    pg.wait_for_timeout(500); assert pg.locator('.shell').count() == 1 and pg.locator('.lock').count() == 0
    print('7) 당겨서 새로고침해도 잠기지 않음 OK')
    ov = pg.evaluate("getComputedStyle(document.documentElement).overscrollBehaviorY"); assert ov == 'none', ov; print('   overscroll-behavior-y:', ov)
    b.close()
print('오류:', errors or '없음'); sys.exit(1 if errors else 0)
