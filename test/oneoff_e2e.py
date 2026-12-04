# 일회성 거래 체크박스 점검: 큰 거래를 체크 → 그래프·합계에서 빠짐 → 체크 해제 → 다시 들어감 (목록은 그대로)
# 사용: python3 test/oneoff_e2e.py <스크린샷 폴더> [포트]
import sys
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8766'
fails, errors = [], []
def check(c, m): print(('ok   ' if c else 'FAIL ') + m); (None if c else fails.append(m))
SEED = """async () => { const { S, persist } = window.__sa; const tx = [];
  for (let m = 1; m <= 6; m++) { const mm = '2026-0' + m; tx.push({ id: 'in' + m, date: mm + '-25 09:00', month: mm, type: '수입', asset: '통장', category: '급여', subcategory: '', description: '월급', amount: 5000000, memo: '' });
    tx.push({ id: 'ex' + m, date: mm + '-10 12:00', month: mm, type: '지출', asset: '카드', category: '식비', subcategory: '', description: '장보기', amount: 2000000, memo: '' }); }
  tx.push({ id: 'big', date: '2026-04-15 10:00', month: '2026-04', type: '수입', asset: '통장', category: '부수입', subcategory: '', description: '보증금 인상분', amount: 300000000, memo: '' });
  S.store.transactions = tx; await persist(); }"""
inc = lambda p: p.evaluate("(() => { const { S } = window.__sa; return monthlyCashflowProbe(); })()") if False else None
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx = b.new_context(viewport={'width': 1360, 'height': 900})
    ctx.add_init_script("localStorage.setItem('sa-test','1')"); p = ctx.new_page(); p.on('pageerror', lambda e: errors.append(str(e))); p.on('dialog', lambda d: d.accept())
    p.goto(f'http://localhost:{PORT}/index.html'); p.fill('input[name=pin]', '2580'); p.fill('input[name=pin2]', '2580'); p.click('button[type=submit]'); p.wait_for_selector('.shell')
    p.evaluate(SEED); p.click('nav button[data-view=cash]'); p.click('.subtabs button[data-sub=flow]'); p.wait_for_selector('#oneoff')
    n0 = p.locator('#oneoff .oo-chk').count(); check(n0 >= 1 and not p.locator('#oneoff .oo-chk[data-id=big]').is_checked(), f'큰 거래가 체크박스 목록에 보임 ({n0}건)')
    t0 = p.inner_text('#main')
    p.check('#oneoff .oo-chk[data-id=big]'); p.wait_for_timeout(600)
    check(p.locator('#oneoff .oo-chk[data-id=big]').is_checked() and p.evaluate("!!window.__sa.S.store.flags.big?.oneOff"), '체크 → 일회성으로 저장')
    check(p.locator('#oneoff .oo-chk').count() == n0, '체크 후에도 목록 그대로')
    p.screenshot(path=f'{OUT}/oo_checked.png', full_page=True)
    t1 = p.inner_text('#main'); check(t0 != t1, '체크하면 그래프·합계 숫자가 바뀜')
    p.uncheck('#oneoff .oo-chk[data-id=big]'); p.wait_for_timeout(600)
    check(not p.evaluate("!!window.__sa.S.store.flags.big?.oneOff") and p.locator('#oneoff .oo-chk').count() == n0, '체크 해제 → 다시 포함, 목록 그대로')
    check(p.inner_text('#main') == t0, '해제하면 처음 숫자로 돌아옴')
    b.close()
print('ERRORS:', errors or '없음'); print('모두 통과' if not fails and not errors else f'실패 {len(fails)}')
