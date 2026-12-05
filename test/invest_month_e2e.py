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
  await persist(); S.view = 'invest'; S.ui.sub = { invest: 'anal' }; window.__sa.renderApp(); }"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx = b.new_context(viewport={'width': 1360, 'height': 900})
    ctx.add_init_script("localStorage.setItem('sa-test','1')"); p = ctx.new_page(); p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(f'http://localhost:{PORT}/index.html'); p.fill('input[name=pin]', '2580'); p.fill('input[name=pin2]', '2580'); p.click('button[type=submit]'); p.wait_for_selector('.shell')
    p.evaluate(SEED); p.wait_for_selector('#ivr', timeout=30000); p.wait_for_timeout(800)
    px = p.evaluate("(() => { const P = window.__sa.S.prices.data; const i = P.months.indexOf('2026-03'); return P.kr['005930'][i]; })()")
    # PDF 계좌만: 3월말 = 6주 × 3월 종가 + 예수금 230만, 넣은 돈 300만
    exp = round(6 * px + 2300000)
    v = p.evaluate("(() => { const M = window.__sa.investMonthly(); const a = M.accts.find((x) => x.id.startsWith('mirae')); const o = a.out.find((x) => x.ym === '2026-03'); return [o.val + o.cash, o.cost, o.dep, o.realized]; })()")
    check(abs(v[0] - exp) < 1, f'3월말 계좌 총액 = 6주×종가 + 예수금 ({v[0]:,.0f} = {exp:,.0f})')
    check(abs(v[1] - 900000) < 1 and abs(v[3] - 200000) < 1, f'매도 후 매입원금 90만·실현손익 +20만 ({v[1]:,.0f}, {v[3]:,.0f})')
    # 현황 분석 · 보유 종목
    check(p.locator('#iv-tabs [data-tab=hold]').count() == 1, '현황 분석 내부 탭(보유 종목) 표시')
    t = p.inner_text('#iv-view'); check('삼성전자' in t and '평가금액' in t, '보유 종목 표에 삼성전자')
    check(p.locator('#iv-fo option').count() == 3, '명의자 선택: 전체·본인·시환')
    p.select_option('#iv-fo', '시환'); p.wait_for_timeout(300)
    check(p.locator('#iv-fa option').count() == 2, '시환만: 계좌 1개 + 전체')
    p.select_option('#iv-fo', 'all'); p.wait_for_timeout(300)
    p.screenshot(path=f'{OUT}/invest_month.png', full_page=True)
    # 투자 요약: 계좌별 현황 표
    p.click('.subtabs button[data-sub=sum]'); p.wait_for_selector('#iv-view section.card')
    t = p.inner_text('#iv-view'); check('미래 ISA' in t and '시환) 키움' in t, '요약: 계좌별 현황에 모든 계좌')
    p.click('#iv-tabs [data-tab=own]'); p.wait_for_timeout(300); t = p.inner_text('#iv-view'); check('시환' in t and '본인' in t, '요약: 명의자별 카드')
    # 매매 이력: 3월 매도 1건, 실현손익 +20만
    p.click('.subtabs button[data-sub=trade]'); p.wait_for_selector('#iv-view section.card'); p.click('#ivr [data-per=all]'); p.wait_for_timeout(300)
    tt = p.inner_text('#iv-view'); check('삼성전자' in tt and '매도' in tt and '+20만' in tt, '매매 이력: 매도 1건 · 실현손익 +20만')
    # 시장 지표
    p.click('.subtabs button[data-sub=market]'); p.wait_for_timeout(1500)
    check('국내' in p.inner_text('#iv-view') and p.locator('#ivr .mkc').count() >= 10, '시장 지표 카드 표시')
    b.close()
print('ERRORS:', errors or '없음'); print('모두 통과' if not fails and not errors else f'실패 {len(fails)}')
