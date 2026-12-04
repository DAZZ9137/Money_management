# 과거 잔액 복원 화면 점검 (가짜 구글 + 가짜 가계, 개인 데이터 없음)
# 흐름: 2025년 뱅샐 ZIP을 손으로 올리며 기준월을 2025-12로 잘못 지정 → 드라이브의 2023~2026년 ZIP 4개 자동 반영 → 기준월 바로잡힘 확인
#       → 홈 기본 기간이 2023.01~2026.11인지, 추정 순자산이 정답과 같은지 → 부동산 이력 반영 → 계좌 잔액 표 → 폰 화면
# 사용: python3 test/history_e2e.py <스크린샷 폴더> [포트]   (필요: openpyxl, zip 명령, node, playwright)
import datetime, json, os, re, sqlite3, subprocess, sys
from urllib.parse import urlparse, parse_qs, unquote
import openpyxl
from playwright.sync_api import sync_playwright

OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8766'
HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(OUT, 'hist_fixtures'); os.makedirs(FIX, exist_ok=True)
subprocess.run(['node', os.path.join(HERE, 'history_fixture.mjs'), os.path.join(FIX, 'world.json')], check=True)
W = json.load(open(os.path.join(FIX, 'world.json'), encoding='utf-8'))
EXPORTED = datetime.datetime(2026, 11, 29, 11, 30, tzinfo=datetime.timezone.utc).timestamp()   # 한국 시각 20:30에 내보냄

def make_zip(name, rows, snap=None, exported=None):
    snap = snap or W['snap']; exported = exported or EXPORTED
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = '뱅샐현황'
    put = lambda r, vals: [ws.cell(row=r, column=i + 2, value=v) for i, v in enumerate(vals)]
    put(1, ['1.고객정보']); put(3, ['이름', '성별']); put(4, ['홍길동', '남'])
    put(6, ['3.재무현황']); put(7, ['설명']); put(8, ['자산', None, None, None, '부채']); put(9, ['항목', '상품명', None, '금액', '항목', '상품명', None, '금액'])
    assets = [a for a in snap['accounts'] if a['side'] == 'asset']; debts = [a for a in snap['accounts'] if a['side'] == 'debt']
    r, lg, rg = 10, None, None
    for i in range(max(len(assets), len(debts))):
        a = assets[i] if i < len(assets) else None; d = debts[i] if i < len(debts) else None
        put(r, [a['bsGroup'] if a and a['bsGroup'] != lg else None, a['name'] if a else None, None, a['amount'] if a else None,
                d['bsGroup'] if d and d['bsGroup'] != rg else None, d['name'] if d else None, None, d['amount'] if d else None])
        lg = a['bsGroup'] if a else lg; rg = d['bsGroup'] if d else rg; r += 1
    put(r, ['총자산', None, None, 0, '총부채']); r += 2
    put(r, ['5.투자현황']); put(r + 1, ['설명']); put(r + 2, ['투자상품종류', '금융사', '상품명', None, '투자원금', '평가금액', '수익률']); r += 3
    for h in snap['holdings']: put(r, [h['kind'], h['broker'], h['name'], None, h['principal'], h['value'], -20]); r += 1
    put(r, ['총계']); r += 2
    put(r, ['6.대출현황']); put(r + 1, ['설명']); put(r + 2, ['대출종류', '금융사', '상품명', None, '대출원금', '대출잔액', '대출금리', '대출신규일', '대출만기일']); r += 3
    for l in snap['loans']: put(r, [l['kind'], l['lender'], l['name'], None, l['principal'], l['balance'], l['rate'], datetime.datetime.fromisoformat(l['opened']), datetime.datetime.fromisoformat(l['maturity'])]); r += 1
    put(r, ['총계'])
    lw = wb.create_sheet('가계부 내역')
    lw.append(['날짜', '시간', '타입', '대분류', '소분류', '내용', '금액', '화폐', '결제수단', '메모'])
    for x in rows:
        d = datetime.datetime.fromisoformat(x['d'])
        lw.append([d.date(), d.time(), x['t'], x['c'], x['s'], x['n'], x['a'], 'KRW', x['p'], None])
    x = os.path.join(FIX, name.split('_')[-1].replace('.zip', '.xlsx')); wb.save(x); os.utime(x, (exported, exported))
    z = os.path.join(FIX, name)
    if os.path.exists(z): os.remove(z)
    subprocess.run(['zip', '-j', '-q', '-P', '4321', z, x], check=True)
    return z

FILES = {}
for y in (2023, 2024, 2025, 2026):
    name = f'2026-11-29_홍길동_{y}-01-01~{y}-{"11-29" if y == 2026 else "12-31"}.zip'
    FILES[f'bs{y}'] = {'name': name, 'mimeType': 'application/zip', 'modifiedTime': f'2026-11-29T11:{30 + y - 2023}:00Z', 'path': make_zip(name, [x for x in W['ledger'] if x['d'].startswith(str(y))])}

# 편한가계부 백업: 급여(수입)와 생활비(지출)
mm = os.path.join(FIX, 'MMGP(hist).mmbak')
if os.path.exists(mm): os.remove(mm)
c = sqlite3.connect(mm)
c.executescript('''
CREATE TABLE ASSETS (ID INTEGER PRIMARY KEY, NIC_NAME TEXT, uid TEXT);
CREATE TABLE ZCATEGORY (ID INTEGER PRIMARY KEY, uid TEXT, NAME TEXT, TYPE INTEGER, pUid TEXT);
CREATE TABLE INOUTCOME (AID INTEGER PRIMARY KEY, uid TEXT, assetUid TEXT, ctgUid TEXT, toAssetUid TEXT, ZCONTENT TEXT, ZDATE TEXT, DO_TYPE TEXT, ZMONEY TEXT, AMOUNT_ACCOUNT REAL, ZDATA TEXT, IS_DEL INTEGER);
INSERT INTO ASSETS VALUES (1,'급여통장','a1'),(2,'생활비통장','a2');
INSERT INTO ZCATEGORY VALUES (1,'1','주수입',0,''),(2,'c2','급여',0,'1'),(3,'7','생활',1,''),(4,'c4','마트',1,'7');
''')
n = 0
for kind, rows in (('0', W['income']), ('1', W['spend'])):
    for x in rows:
        n += 1; ms = int(datetime.datetime.fromisoformat(x['d']).timestamp() * 1000)
        c.execute('INSERT INTO INOUTCOME VALUES (?,?,?,?,?,?,?,?,?,?,?,0)', (n, f't{n}', 'a1' if kind == '0' else 'a2', 'c2' if kind == '0' else 'c4', '', '급여' if kind == '0' else '마트', str(ms), kind, f"{x['amount']}.0", float(x['amount']), ''))
c.commit(); c.close()
FILES['mm1'] = {'name': 'MMGP(26-11-29-194753).mmbak', 'mimeType': 'application/vnd.com.realbyteapps.moneymanager', 'modifiedTime': '2026-11-29T10:47:55Z', 'path': mm}

def handle(route, request):
    u = urlparse(request.url); q = parse_qs(u.query); path = u.path
    if path == '/drive/v3/about': return route.fulfill(status=200, content_type='application/json', body=json.dumps({'user': {'emailAddress': 'dazz@example.com'}}))
    m = re.match(r'^/drive/v3/files/?([^/]*)$', path)
    if m and not m.group(1):
        qs = unquote(q['q'][0])
        if 'google-apps.folder' in qs: return route.fulfill(status=200, content_type='application/json', body=json.dumps({'files': [{'id': 'fold-app'}]}))
        hits = [dict(id=k, name=v['name'], mimeType=v['mimeType'], modifiedTime=v['modifiedTime'], parents=['fold-mm']) for k, v in FILES.items()
                if ('moneymanager' in qs and k.startswith('mm')) or ('zip' in qs and k.startswith('bs'))]
        hits.sort(key=lambda f: f['modifiedTime'], reverse=True)
        return route.fulfill(status=200, content_type='application/json', body=json.dumps({'files': hits}))
    if m and q.get('alt') == ['media']:
        return route.fulfill(status=200, content_type='application/octet-stream', body=open(FILES[m.group(1)]['path'], 'rb').read())
    route.fulfill(status=400, body='{}')

FAKE_GIS = """
localStorage.setItem('sa-client-id', 'test-client.apps.googleusercontent.com');
window.google = { accounts: { oauth2: { initTokenClient: (cfg) => {
  const c = { callback: cfg.callback, requestAccessToken(opt) { setTimeout(() => c.callback({ access_token: 'tok', expires_in: 3600, scope: opt.scope || cfg.scope }), 50); } };
  return c; } } } };
"""
errors, fails = [], []
def check(cond, msg):
    print(('ok   ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)
man = lambda v: re.sub(r'\.?0+$', '', f'{v / 1e8:.2f}') + '억'   # 앱의 억 단위 표기와 같게

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(); ctx.add_init_script(FAKE_GIS); ctx.route('https://www.googleapis.com/**', handle)
    p = ctx.new_page(); p.set_viewport_size({'width': 1440, 'height': 900})
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(f'http://localhost:{PORT}/index.html')
    p.fill('input[name=pin]', '2580'); p.fill('input[name=pin2]', '2580'); p.click('button[type=submit]')
    # 1) 2025년 ZIP을 손으로 올리면서 기준월을 2025-12로 바꿔 저장(실제로 있었던 실수)
    p.click('.subtabs button[data-sub=import]'); p.wait_for_selector('#drop'); p.set_input_files('#file', FILES['bs2025']['path'])
    p.wait_for_selector('#bs-pw'); p.fill('#bs-pw input[name=pw]', '4321'); p.check('#bs-pw input[name=keep]'); p.click('#bs-pw button.primary')
    p.wait_for_selector('#bs-month'); p.fill('#bs-month', '2025-12'); p.dispatch_event('#bs-month', 'change'); p.wait_for_selector('#bs-ok')
    check('내보낸 달(2026년 11월)과 다릅니다' in p.inner_text('#ingest .plan'), '1) 기준월을 과거로 바꾸면 미리보기에서 경고')
    p.click('#bs-ok'); p.wait_for_selector('#nw-mode')
    check('내보낸 달로 바로잡아' in p.inner_text('#main'), '   저장 후 홈: 어긋난 스냅샷을 내보낸 달로 바로잡았다는 안내')
    check('2026.11 내역이 없습니다' in p.inner_text('#main'), '   2025년 내역만으로는 복원 불가 사유 표시(잔액 시점과 내역이 이어지지 않음)')
    # 2) 드라이브의 편한가계부 백업 + 2023~2026년 ZIP 4개 자동 반영
    p.click('nav button[data-view=data]'); p.wait_for_selector('#src-check'); p.click('#src-check')
    p.wait_for_function("document.querySelector('#toasts')?.innerText.includes('드라이브에서 반영')", timeout=60000)
    toast = p.inner_text('#toasts').split('\n')[-1]
    check('뱅샐 4개 파일' in toast and '2026년 11월' in toast and '편한가계부 47개월' in toast, f'2) 드라이브 ZIP 4개·가계부 자동 반영: {toast}')
    facts = p.inner_text('#sub > .setpane:nth-child(3) .facts')
    check('1개월' in facts and '2026-11' in facts and '바로잡은 것' not in facts, '   스냅샷 1개(2026-11)로 정리, 잘못 저장한 2025-12는 같은 내보내기라 지움')
    check('438건' in facts and '2023-01 ~ 2026-10' in facts, '   뱅샐 내역 438건, 복원 범위 2023-01 ~ 2026-10')
    p.click('#src-check'); p.wait_for_timeout(1200)
    check('새 가계부·뱅샐·증권사 파일이 없습니다' in p.inner_text('#toasts'), '   다시 눌러도 같은 파일을 또 읽지 않음')
    # 3) 홈: 기본 기간 = 전체(2023.01~2026.11), 추정 순자산
    p.click('nav button[data-view=home]'); p.wait_for_selector('#hist-trend')
    bar = p.inner_text('.pbar')
    check('2023.01 ~ 2026.11' in bar and p.locator('.pbar [data-pp=all].on').count() == 1, f'3) 홈 기본 기간 전체: {bar.splitlines()[-1][:40]}')
    check('2023.01 ~ 2026.10' in p.inner_text('#main') and '추정값' in p.inner_text('#main'), '   복원 범위 안내')
    p.screenshot(path=f'{OUT}/h1_home_no_estate.png', full_page=True)
    # 4) 부동산 이력 붙여넣기 → 원가 기준 추정이 정답과 일치
    p.click('nav button[data-view=estate]'); p.click('.subtabs button[data-sub=history]')
    p.fill('#ev-bulk', W['estate']); p.click('#ev-bulk-add'); p.wait_for_selector('#ev-fill'); p.click('#ev-fill'); p.wait_for_timeout(500)
    p.click('nav button[data-view=home]'); p.wait_for_selector('#hist-trend')
    kp = p.inner_text('.card:has(> h2:has-text("변화 분석")) .kpis')
    check(man(W['truth']['first']) in kp and man(W['truth']['last']) in kp, f"4) 변화 분석 시작·종료(원가 기준)가 정답과 같음: {man(W['truth']['first'])} → {man(W['truth']['last'])}")
    check(f"매도 차익·기타 +{man(W['gain'])}" in kp.replace('\n', ' '), f"   원인 나누기: 가계부 저축을 뺀 나머지가 옛집 매도 차익({man(W['gain'])})과 같음")
    p.add_style_tag(content='.topbar, .pane { position: static !important; }')   # 캡처에서 고정 메뉴가 화면을 가리지 않게(다음 새로고침까지)
    p.locator('#hist-trend details summary').click(); p.locator('.card:has(> h2:has-text("변화 분석")) details summary').click()
    p.screenshot(path=f'{OUT}/h2_home.png', full_page=True)
    p.locator('#hist-trend').screenshot(path=f'{OUT}/h2_trend.png'); p.locator('.card:has(> h2:has-text("변화 분석"))').screenshot(path=f'{OUT}/h2_change.png')
    for mode in ('dAmt', 'mbar', 'groups'):
        p.click(f'#nw-mode [data-nw={mode}]'); p.wait_for_selector('#hist-trend')
    p.screenshot(path=f'{OUT}/h3_home_groups.png', full_page=True)
    p.click('#nw-mode [data-nw=amt]')
    p.click('.pbar [data-pp="1y"]'); p.wait_for_function("document.querySelector('.pbar-info')?.innerText.includes('2025.12')")
    check('2025.12 ~ 2026.11' in p.inner_text('.pbar') and '25.12' in p.inner_text('#hist-trend h2'), '   기간을 1년으로 바꾸면 그 구간만')
    p.click('.pbar [data-pp=all]'); p.wait_for_function("document.querySelector('.pbar-info')?.innerText.includes('2023.01')")
    # 5) 현금·소비: 기본 기간 전체, 계좌 잔액 표
    p.click('nav button[data-view=cash]'); p.click('.subtabs button[data-sub=flow]'); p.wait_for_selector('.kpis')
    check('2023.01 ~ 2026.11' in p.inner_text('.pbar'), '5) 현금흐름 기본 기간 2023.01 ~ 2026.11')
    check('앞쪽 절반' in p.inner_text('#main'), '   전체 기간에서는 기간 앞·뒤 절반으로 변화 비교')
    p.screenshot(path=f'{OUT}/h4_cash.png', full_page=True)
    p.click('.subtabs button[data-sub=acc]'); p.wait_for_selector('#restore-card')
    p.select_option('.pbar[data-pkey=acc] [data-pu]', 'y'); p.wait_for_function("document.querySelectorAll('.restore-tbl thead th').length === 5")
    row = re.sub(r'\s+', ' ', p.inner_text('.restore-tbl tbody tr:has-text("급여통장")'))
    want = [man(v) for v in W['truth']['salaryAcct'].values()]
    check(all(s in row for s in want), f"   계좌 잔액 표: 급여통장 2023·2024·2025년 말 잔액이 정답({'·'.join(want)})과 같음: {row[:70]}")
    p.select_option('.pbar[data-pkey=acc] [data-pu]', 'auto'); p.wait_for_function("document.querySelectorAll('.restore-tbl thead th').length > 5")
    p.locator('#restore-card details summary').click()
    p.screenshot(path=f'{OUT}/h5_accounts.png', full_page=True); p.locator('#restore-card').screenshot(path=f'{OUT}/h5_restore.png')
    # 6) 잠갔다 열어도 유지, 폰 화면
    p.set_viewport_size({'width': 390, 'height': 844})
    p.goto(f'http://localhost:{PORT}/index.html'); p.fill('input[name=pin]', '2580'); p.click('button[type=submit]'); p.wait_for_selector('#hist-trend')
    check(p.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), '6) 폰(390px) 홈: 가로 넘침 없음')
    p.screenshot(path=f'{OUT}/h6_phone_home.png', full_page=True)
    p.click('nav button[data-view=cash]'); p.click('.subtabs button[data-sub=acc]'); p.wait_for_selector('#restore-card')
    check(p.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), '   폰 계좌 잔액: 가로 넘침 없음(표는 카드 안에서 스크롤)')
    p.screenshot(path=f'{OUT}/h7_phone_accounts.png', full_page=True)
    # 7) 다른 날 내보낸 스냅샷이 하나 더 생기면(예: 6월 말) 두 시점 사이 내역으로 복원 오차를 검증한다
    p.set_viewport_size({'width': 1440, 'height': 900})
    name = '2026-06-30_홍길동_2026-01-01~2026-06-30.zip'
    mid = datetime.datetime(2026, 6, 30, 3, 0, tzinfo=datetime.timezone.utc).timestamp()   # 한국 시각 6월 30일 12:00
    FILES['bsmid'] = {'name': name, 'mimeType': 'application/zip', 'modifiedTime': '2026-06-30T03:05:00Z', 'path': make_zip(name, [x for x in W['ledger'] if '2026-01-01' <= x['d'] <= '2026-06-30T12:00'], W['snapMid'], mid)}
    p.click('nav button[data-view=data]'); p.wait_for_selector('#src-check'); p.click('#src-check')
    p.wait_for_function("document.querySelector('#toasts')?.innerText.includes('2026년 6월')", timeout=60000)
    p.click('nav button[data-view=home]'); p.wait_for_selector('#hist-trend'); p.locator('#hist-trend details summary').click()
    facts = re.sub(r'\s+', ' ', p.inner_text('#hist-trend details'))
    check('검증 2026.06 ← 2026.11' in facts and '차이 합 0원' in facts, '7) 스냅샷이 두 시점이면 검증 결과 표시: ' + (re.search(r'검증 2026\.06[^·]*', facts).group(0)[:70] if '검증 2026.06' in facts else facts[:80]))
    check('2026.06·2026.11' in p.inner_text('#main'), '   실제 스냅샷 두 달은 실제 값, 나머지는 추정')
    p.locator('#hist-trend').screenshot(path=f'{OUT}/h8_two_snapshots.png')
    # 8) v0.13 메뉴 구조: 투자(요약·보유·성과), 옆 상세 창, 설정 분리
    p.set_viewport_size({'width': 1440, 'height': 900})
    drawer_open = lambda: p.evaluate("document.querySelector('#drawer')?.classList.contains('open') || false")
    p.click('nav button[data-view=invest]'); p.wait_for_selector('.subtabs')
    subs = [b.inner_text() for b in p.locator('.subtabs button').all()]
    check(subs == ['요약', '보유·구성', '성과 지표', '증권사 실적', '시장 지표'], '8) 투자 하위 메뉴: ' + ' / '.join(subs))
    txt = p.inner_text('#main')
    check('기간별 투자 흐름' not in txt and txt.count('투자자산·원금·순입금 추이') <= 1, '   투자 요약에 흐름·추이가 한 번만 나옴')
    p.click('.subtabs button[data-sub=hold]'); p.wait_for_selector('#hold-card')
    check('투자자산·원금·순입금 추이' not in p.inner_text('#main') and '투자 이체 흐름' not in p.inner_text('#main'), '   보유·구성에는 기간 흐름이 중복되지 않음')
    rows = p.locator('tr[data-detail^="inv-broker"]')
    if rows.count():
        rows.first.click(); p.wait_for_selector('#drawer.open')
        check('보유 종목' in p.inner_text('#drawer-title'), '   증권사 행을 누르면 옆 상세 창: ' + p.inner_text('#drawer-title'))
        p.keyboard.press('Escape'); p.wait_for_timeout(300)
        check(not drawer_open(), '   ESC로 상세 창 닫힘')
    else:
        check(False, '   증권사 행 없음(픽스처에 보유 종목이 필요)')
    p.click('.subtabs button[data-sub=sum]'); p.wait_for_timeout(200)
    p.click('[data-detail^="inv-flows"]'); p.wait_for_selector('#drawer.open')
    check('투자 이체 내역' in p.inner_text('#drawer-title'), '   투자 이체 내역은 상세 창에서')
    p.screenshot(path=f'{OUT}/v13_invest_drawer.png')
    p.click('.drawer-box [data-dclose]'); p.wait_for_timeout(300)
    p.click('nav button[data-view=home]'); p.wait_for_selector('.donut')
    if p.locator('.dlegend li[data-detail]').count():
        p.locator('.dlegend li[data-detail]').first.click(); p.wait_for_selector('#drawer.open')
        check('구성' in p.inner_text('#drawer-title') and p.locator('.drawer-body table').count() == 1, '   홈 자산 구성 항목 → 계좌 목록 상세 창')
        p.keyboard.press('Escape')
    p.click('[data-detail="why|basis"]'); p.wait_for_selector('#drawer.open')
    check('추정값' in p.inner_text('.drawer-body'), '   "숫자 기준 설명"이 옆 창에 나옴')
    p.keyboard.press('Escape'); p.wait_for_timeout(300)
    p.click('nav button[data-view=cash]'); p.wait_for_selector('.kpis')
    tr = p.locator('tr[data-detail^="month|"]')
    if tr.count():
        tr.first.click(); p.wait_for_selector('#drawer.open')
        check('지출 상위 분류' in p.inner_text('.drawer-body'), '   현금흐름 월 행 → 그 달 상세 창')
        p.keyboard.press('Escape')
    p.click('nav button[data-view=data]'); p.wait_for_selector('.subtabs')
    ds = [b.inner_text() for b in p.locator('.subtabs button').all()]
    check(ds == ['① 자료 넣기', '②③ 드라이브 저장·불러오기', '데이터 관리', '앱 설정'], '   설정 하위 메뉴: ' + ' / '.join(ds))
    check(p.locator('#pin-change').is_hidden() and p.locator('#src-check').is_visible(), '   가져오기 화면에는 잠금 설정이 보이지 않음')
    p.click('.subtabs button[data-sub=app]')
    check(p.locator('#pin-change').is_visible() and p.locator('#theme-seg').is_visible() and p.locator('#bk-out').is_hidden(), '   앱 설정 화면: 잠금·테마만 보임')
    p.click('.subtabs button[data-sub=manage]')
    check(p.locator('#kw-form').is_visible() and p.locator('#bk-out').is_hidden() and p.locator('#pin-change').is_hidden(), '   데이터 관리 화면: 점검·분석 기준 (백업 파일은 드라이브 탭으로 이동)')
    p.set_viewport_size({'width': 390, 'height': 844})
    p.click('nav button[data-view=invest]'); p.wait_for_selector('.subtabs'); p.click('.subtabs button[data-sub=hold]'); p.wait_for_selector('#hold-card')
    if p.locator('tr[data-detail^="inv-broker"]').count():
        p.locator('tr[data-detail^="inv-broker"]').first.click(); p.wait_for_selector('#drawer.open'); p.wait_for_timeout(400)
        box = p.locator('.drawer-box').bounding_box()
        check(box['y'] > 100 and box['width'] >= 380 and p.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), '   폰: 상세 창이 아래에서 올라오는 시트로 열림')
        p.screenshot(path=f'{OUT}/v13_phone_drawer.png')
    b.close()
print('ERRORS:', errors or '없음')
print('실패 %d건' % len(fails) if fails or errors else '모두 통과')
sys.exit(1 if fails or errors else 0)
