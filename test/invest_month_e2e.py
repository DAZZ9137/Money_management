# 월말 평가 점검(합성 자료): 증권사 PDF 행 + ETF쇼핑 계좌 → 월말 보유 × 종가, 넣은 돈·예수금, 아이 계좌 필터
# 사용: python3 test/invest_month_e2e.py <스크린샷 폴더> [포트]  (서버 폴더에 data/prices_monthly.json 필요)
import sys
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8801'
fails, errors = [], []
def check(c, m): print(('ok   ' if c else 'FAIL ') + m); (None if c else fails.append(m))
# 삼성전자(005930) 10주를 1월에 사고, 3월에 4주 팔기. 입금 300만, 예수금은 잔고(bal)로.
SEED = """async () => { const { S, persist } = window.__sa; const A = 'mirae:00…0001';
  const r = (d, t, k, q, p, a, bal, x = {}) => ({ d, t, k, n: '삼성전자보통주', c: 'A005930', q, p, a, f: 0, x: 0, it: 0, bal, cur: 'KRW', acct: A, seq: 0, id: d + t, ...x });
  S.store.broker.rows = [
    { d: '2026-01-02', t: 'IN', k: '이체입금', n: '', q: 0, p: 0, a: 3000000, f: 0, x: 0, bal: 3000000, cur: 'KRW', acct: A, seq: 0, id: 'in1' },
    r('2026-01-05', 'BUY', '주식매수', 10, 150000, 1500000, 1500000),
    r('2026-03-10', 'SELL', '주식매도', 4, 200000, 800000, 2300000)];
  S.store.broker.files = [{ acctKey: A, from: '2026-01-02', to: '2026-03-31', at: '2026-04-01', name: 't.pdf' }];
  S.store.etf = { at: '2026-12-01', file: 't.xlsx', warn: [], accts: [
    { id: 'etf:미래 ISA', name: '미래 ISA', owner: '본인', hold: [], trades: [{ mk: 'KR', code: '005930', n: '삼성전자', side: 'B', px: 200000, q: 2, d: '2026-04-15' }] },
    { id: 'etf:시환) 키움', name: '시환) 키움', owner: '시환', hold: [], trades: [{ mk: 'KR', code: '005930', n: '삼성전자', side: 'B', px: 200000, q: 1, d: '2026-07-04' }] }] };
  await persist(); S.view = 'invest'; S.ui.sub = { invest: 'sum' }; window.__sa.renderApp(); }"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx = b.new_context(viewport={'width': 1360, 'height': 900})
    ctx.add_init_script("localStorage.setItem('sa-test','1')"); p = ctx.new_page(); p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(f'http://localhost:{PORT}/index.html'); p.fill('input[name=pin]', '2580'); p.fill('input[name=pin2]', '2580'); p.click('button[type=submit]'); p.wait_for_selector('.shell')
    p.evaluate(SEED); p.wait_for_selector('#im-owner', timeout=20000)
    px = p.evaluate("(() => { const P = window.__sa.S.prices.data; const i = P.months.indexOf('2026-03'); return P.kr['005930'][i]; })()")
    # PDF 계좌만: 3월말 = 6주 × 3월 종가 + 예수금 230만, 넣은 돈 300만
    p.select_option('#im-acct', 'mirae:00…0001'); p.wait_for_timeout(300)
    p.click('details.card >> text=월말 숫자 표'); tbl = p.inner_text('details.card >> nth=0')
    exp = round(6 * px + 2300000)
    v = p.evaluate("(() => { const M = window.__sa.investMonthly(); const a = M.accts.find((x) => x.id.startsWith('mirae')); const o = a.out.find((x) => x.ym === '2026-03'); return [o.val + o.cash, o.cost, o.dep, o.realized]; })()")
    check(abs(v[0] - exp) < 1, f'3월말 계좌 총액 = 6주×종가 + 예수금 ({v[0]:,.0f} = {exp:,.0f})')
    check(abs(v[1] - 900000) < 1 and abs(v[3] - 200000) < 1, f'매도 후 매입원금 90만·실현손익 +20만 ({v[1]:,.0f}, {v[3]:,.0f})')
    check('넣은 돈' in p.inner_text('.kpis') and '300만원' in p.inner_text('.kpis'), '넣은 돈 300만 표시')
    p.click('#im-owner [data-o="시환"]'); p.wait_for_timeout(300)
    k = p.inner_text('.kpis'); check('매입원금' in k and '20만원' in k and '자료 없음' in k, '시환만: 매입원금 20만 · 예수금 자료 없음')
    p.click('#im-owner [data-o="all"]'); p.wait_for_timeout(300)
    check(p.locator('#im-acct option').count() == 4, '전체: 계좌 3개 + 전체 선택')
    p.screenshot(path=f'{OUT}/invest_month.png', full_page=True)
    b.close()
print('ERRORS:', errors or '없음'); print('모두 통과' if not fails and not errors else f'실패 {len(fails)}')
