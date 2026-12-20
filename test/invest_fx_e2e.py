# 증권사 PDF 계좌의 외화(미국) 보유 평가: 티커가 있으면 종가×환율, 없으면 산 달러×환율(원가), 달러 외 통화는 빼고 '평가 누락 가능' 경고
# 사용: python3 test/invest_fx_e2e.py <스크린샷 폴더> [포트]  (서버 폴더에 data/prices_monthly.json 필요) — 가상 자료만 쓴다
import sys
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8801'
fails, errors = [], []
def check(c, m): print(('ok   ' if c else 'FAIL ') + m); (None if c else fails.append(m))
SEED = """async () => { const { S, persist } = window.__sa; const A = 'meritz:30…9999', B = 'kiwoom:50…8888';
  const base = (acct, d, t, k, a, bal, x = {}) => ({ d, t, k, n: '', q: 0, p: 0, a, f: 0, x: 0, it: 0, bal, cur: 'KRW', acct, seq: 0, id: acct + d + t + k, ...x });
  S.store.broker.rows = [
    // A: 300만 넣고 130만 환전 → 테슬라(티커 있음) 2주 + 이름만 있는 종목 1주(티커 없음, 달러 원가 평가)
    base(A, '2026-01-02', 'IN', '전자계좌입금', 3000000, 3000000),
    base(A, '2026-01-05', 'FX', '환전', 1300000, 1700000),
    base(A, '2026-01-06', 'BUY', '해외주식매수대금', 0, null, { n: '테슬라', c: 'TSLA.OQ', q: 2, p: 429, fa: 858, cur: 'USD' }),
    base(A, '2026-01-06', 'BUY', '해외주식매수대금', 0, null, { n: '없는회사', c: 'ZZZZ.N', q: 1, p: 100, fa: 100, cur: 'USD' }),
    base(A, '2026-01-07', 'BUY', '해외주식매수대금', 0, null, { n: 'VANGUARD DIVIDEND APPRECIATION', c: 'VIG.AX', q: 2, p: 215, fa: 430, cur: 'USD' }),
    // B: 500만 넣고 490만 환전 → 엔화 종목(환율 자료 없음)만 보유: 평가가 빠져 경고 대상
    base(B, '2026-01-02', 'IN', '이체입금', 5000000, 5000000),
    base(B, '2026-01-05', 'FX', '환전', 4900000, 100000),
    base(B, '2026-01-06', 'BUY', '해외주식매수', 0, null, { n: '도쿄회사', q: 10, p: 1000, fa: 10000, cur: 'JPY' })];
  S.store.broker.files = [{ acctKey: A, from: '2026-01-02', to: '2026-03-31', at: '2026-04-01', name: 'a.pdf' }, { acctKey: B, from: '2026-01-02', to: '2026-03-31', at: '2026-04-01', name: 'b.pdf' }];
  S.store.etf = { at: '2026-12-01', file: 't.xlsx', warn: [], accts: [] };
  await persist(); S.view = 'invest'; S.ui.sub = { invest: 'sum' }; window.__sa.renderApp(); }"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx = b.new_context(viewport={'width': 1360, 'height': 900})
    ctx.add_init_script("localStorage.setItem('sa-test','1')"); p = ctx.new_page(); p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(f'http://localhost:{PORT}/index.html'); p.fill('input[name=pin]', '2580'); p.fill('input[name=pin2]', '2580'); p.click('button[type=submit]'); p.wait_for_selector('.shell')
    p.evaluate(SEED); p.wait_for_selector('#ivr', timeout=30000); p.wait_for_timeout(800)
    v = p.evaluate("""(() => { const P = window.__sa.S.prices.data; const i = P.months.indexOf('2026-01'); const M = window.__sa.investMonthly();
      const a = M.accts.find((x) => x.id.startsWith('meritz')), b = M.accts.find((x) => x.id.startsWith('kiwoom')); const o = a.out.find((x) => x.ym === '2026-01'), ob = b.out.find((x) => x.ym === '2026-01');
      return { tsla: P.us.TSLA[i], vig: P.us.VIG[i], fx: P.fx[i], val: o.val, cash: o.cash, n: o.n, hold: o.hold.map((h) => [h.name, h.mk, h.code, Math.round(h.val)]), miss: a.miss, bTot: ob.val + ob.cash, bN: ob.n, bSkip: b.usSkip }; })()""")
    exp = 2 * v['tsla'] * v['fx'] + 100 * v['fx'] + 2 * v['vig'] * v['fx']
    check(abs(v['val'] - exp) < 2, f"A 해외 평가 = 테슬라 2주×종가×환율 + 없는회사 100달러×환율(원가) ({v['val']:,.0f} = {exp:,.0f})")
    check(v['n'] == 3 and v['cash'] == 1700000, f"A 보유 3종목, 예수금 170만 (n={v['n']}, cash={v['cash']})")
    check(any(h[2] == 'VIG' for h in v['hold']), '거래소 접미사가 .AX인 코드(VIG.AX)도 시세 티커로 연결')
    check(any(h[0] == '테슬라' and h[1] == 'US' and h[2] == 'TSLA' for h in v['hold']), '티커 TSLA.OQ → TSLA 시세 연결')
    check('없는회사' in v['miss'], '시세 없는 외화 종목은 원가 평가 목록에 표시')
    check(v['bSkip'] == 1 and v['bN'] == 0 and v['bTot'] == 100000, f"엔화 종목은 평가에서 빼고 예수금만 남음 (skip={v['bSkip']}, 총액={v['bTot']:,.0f})")
    t = p.inner_text('#iv-view')
    check('평가 누락 가능' in t, '넣은 돈 500만 → 평가 10만 계좌에 경고 표시')
    check(t.count('평가 누락 가능') == 1 and '메리츠증권 30…9999' not in t.split('평가 누락 가능')[1].split('확인해 주세요')[0], '정상 계좌(A)는 경고 대상이 아님')
    import re
    big = re.findall(r'[+−-]?\d{4,}(?:,\d{3})*(?:\.\d+)?%', t)
    check(not big, f'비정상적으로 큰 수익률 없음 {big[:3]}')
    p.evaluate("(() => { window.__sa.S.view = 'check'; (window.__sa.S.ui.sub ||= {}).check = 'verify'; window.__sa.renderApp(); })()")
    p.wait_for_selector('#sub .card', timeout=10000); p.wait_for_timeout(300)
    vt = p.inner_text('#sub')
    check('확인할 항목' in p.inner_text('.tab-head') and '드라이브 자료 전부 다시 불러오기' in vt, '점검 > 확인할 항목 탭에 순서 안내 표시')
    check('계좌별 점검표' in vt and '메리츠증권 30…9999' in vt and '키움증권' in vt, '계좌별 점검표에 두 계좌 표시')
    rowA = [r for r in vt.split('\n') if '메리츠증권 30…9999' in r]
    check('평가 누락 가능' in vt.split('키움증권')[-1] and '달러가 아닌 외화' in vt, '엔화 계좌는 평가 누락·달러 외 통화 경고')
    check(not any('평가 누락 가능' in r for r in rowA), '정상 계좌는 평가 누락 경고 없음')
    p.screenshot(path=f'{OUT}/verify_tab.png', full_page=True)
    p.screenshot(path=f'{OUT}/invest_fx.png', full_page=True)
    b.close()
print('ERRORS:', errors or '없음'); print('모두 통과' if not fails and not errors else f'실패 {len(fails)}')
