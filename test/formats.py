# 가짜 데이터로 편한가계부 백업(.mmbak)과 뱅크샐러드 ZIP(암호)을 만들어 앱 파서(src)를 점검한다. 개인 데이터 없음.
# 사용: python3 test/formats.py [가짜 파일을 남길 폴더]   (필요: openpyxl, zip 명령, node)
import os, sqlite3, subprocess, sys, tempfile, json, openpyxl
d = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
os.makedirs(d, exist_ok=True)
for f in ('MMGP(test).mmbak', 'bs.zip'):
    if os.path.exists(os.path.join(d, f)): os.remove(os.path.join(d, f))
mm = os.path.join(d, 'MMGP(test).mmbak')
c = sqlite3.connect(mm)
c.executescript('''
CREATE TABLE ASSETS (ID INTEGER PRIMARY KEY, NIC_NAME TEXT, uid TEXT);
CREATE TABLE ZCATEGORY (ID INTEGER PRIMARY KEY, uid TEXT, NAME TEXT, TYPE INTEGER, pUid TEXT);
CREATE TABLE INOUTCOME (AID INTEGER PRIMARY KEY, uid TEXT, assetUid TEXT, ctgUid TEXT, toAssetUid TEXT, ZCONTENT TEXT, ZDATE TEXT, DO_TYPE TEXT, ZMONEY TEXT, AMOUNT_ACCOUNT REAL, ZDATA TEXT, IS_DEL INTEGER);
INSERT INTO ASSETS VALUES (1,'급여통장','a1'),(2,'생활비통장','a2');
INSERT INTO ZCATEGORY VALUES (1,'1','주수입',0,''),(2,'c2','급여',0,'1'),(3,'7','식품',1,''),(4,'c4','외식',1,'7');
''')
rows = [('t1','a1','c2','', '급여', '2026-01-20T09:00:00+09:00', '0', 3000000),
        ('t2','a2','c4','', '식당', '2026-01-21T12:00:00+09:00', '1', 12000),
        ('t3','a2','c4','', '식당', '2026-01-21T12:00:00+09:00', '1', 12000),  # 같은 내용 2건(실제 2번 결제)
        ('t4','a1','',  'a2', '생활비', '2026-01-22T10:00:00+09:00', '3', 500000),
        ('t5','a2','',  'a1', '생활비', '2026-01-22T10:00:00+09:00', '4', 500000),
        ('t6','a2','-4','', '차액', '2026-01-23T10:00:00+09:00', '7', 100)]
from datetime import datetime
for i, (uid, a, ctg, to, txt, dt, typ, amt) in enumerate(rows):
    ms = int(datetime.fromisoformat(dt).timestamp() * 1000)
    c.execute('INSERT INTO INOUTCOME VALUES (?,?,?,?,?,?,?,?,?,?,?,0)', (i + 1, uid, a, ctg, to, txt, str(ms), typ, f'{amt}.0', float(amt), ''))
c.commit(); c.close()

wb = openpyxl.Workbook(); ws = wb.active; ws.title = '뱅샐현황'
put = lambda r, vals: [ws.cell(row=r, column=i + 2, value=v) for i, v in enumerate(vals)]
put(1, ['1.고객정보']); put(3, ['이름', '성별']); put(4, ['홍길동', '남'])
put(6, ['3.재무현황']); put(7, ['설명']); put(8, ['자산', None, None, None, '부채'])
put(9, ['항목', '상품명', None, '금액', '항목', '상품명', None, '금액'])
put(10, ['자유입출금 자산', '생활비통장', None, 1000000, '장기대출', '전세대출', None, 100000000])
put(11, [None, '마이너스', None, -5000000, None, '마이너스 통장', None, 5000000])
put(12, ['투자성 자산', '삼성전자', None, 700000]); put(13, [None, '종합', None, 30000])
put(14, ['부동산', '아파트', None, 1000000000])
put(15, ['총자산', None, None, 0, '총부채'])
put(17, ['5.투자현황']); put(18, ['설명']); put(19, ['투자상품종류', '금융사', '상품명', None, '투자원금', '평가금액', '수익률'])
put(20, ['주식', '가상증권', '삼성전자', None, 1000000, 700000, -30]); put(21, ['총계'])
put(23, ['6.대출현황']); put(24, ['설명']); put(25, ['대출종류', '금융사', '상품명', None, '대출원금', '대출잔액', '대출금리', '대출신규일', '대출만기일'])
put(26, ['은행 대출', '가상은행', '전세대출', None, 100000000, 100000000, 4.5, datetime(2025, 4, 1), datetime(2027, 4, 1)]); put(27, ['총계'])
lw = wb.create_sheet('가계부 내역')
lw.append(['날짜', '시간', '타입', '대분류', '소분류', '내용', '금액', '화폐', '결제수단', '메모'])
for mo in (9, 10, 11):
    lw.append([datetime(2025, mo, 20), None, '이체', '저축', '미분류', '가상회사', 3000000, 'KRW', '급여통장', None])  # 급여인데 이체
    lw.append([datetime(2025, mo, 21), None, '이체', '미분류', '미분류', '홍길동', -500000, 'KRW', '급여통장', None])  # 내 계좌 간 이동
    lw.append([datetime(2025, mo, 21), None, '이체', '미분류', '미분류', '홍길동', 500000, 'KRW', '생활비통장', None])
    lw.append([datetime(2025, mo, 25), None, '이체', '미분류', '미분류', '보험료 KB손해', -38000, 'KRW', '생활비통장', None])
    lw.append([datetime(2025, mo, 26), None, '지출', '미분류', '미분류', '스타벅스 강남', -5000, 'KRW', '체크카드', None])
x = os.path.join(d, '2025-01-01~2025-12-31.xlsx'); wb.save(x)
z = os.path.join(d, 'bs.zip')
subprocess.run(['zip', '-j', '-q', '-P', '4321', z, x], check=True)

js = f'''
import {{ readFile }} from 'node:fs/promises';
import {{ parseMoneyManagerBackup }} from '{os.getcwd()}/src/sqlite.js';
import {{ readBanksalad, parseBanksalad, snapshotSummary, zipNeedsPassword, planImport }} from '{os.getcwd()}/src/core.js';
const ok = (c, m) => {{ if (!c) {{ console.log('실패:', m); process.exitCode = 1; }} else console.log('통과:', m); }};
const mm = parseMoneyManagerBackup(await readFile({json.dumps(mm)}));
ok(mm.transactions.length === 4, '백업 거래 4건(이체 입금·잔액수정 제외) — ' + mm.transactions.length);
ok(planImport([], [{{ name: 'b', transactions: mm.transactions }}]).duplicatesRemoved === 0, '같은 내용 실제 거래 2건이 합쳐지지 않음');
const sal = mm.transactions.find((t) => t.type === '수입');
ok(sal.category === '주수입' && sal.subcategory === '급여' && sal.date === '2026-01-20T09:00:00', '수입 분류·한국시각 ' + JSON.stringify([sal.category, sal.subcategory, sal.date]));
const tr = mm.transactions.find((t) => t.type === '이체지출');
ok(tr.asset === '급여통장' && tr.category === '생활비통장', '이체: 출발 계좌·대상 계좌');
const buf = await readFile({json.dumps(z)});
ok(await zipNeedsPassword(buf), 'ZIP 암호 감지');
let bad = false; try {{ await readBanksalad(buf, '0000'); }} catch (e) {{ bad = e.code === 'password'; }}
ok(bad, '틀린 비밀번호 거부');
const r = await readBanksalad(buf, '4321');
const p = parseBanksalad(r.rows);
ok(p.holdings.length === 1 && p.loans.length === 1 && p.loans[0].maturity === '2027-04-01', '종목·대출 읽기');
ok(p.accounts.find((a) => a.name === '마이너스').dup, '마이너스통장 중복 표시');
ok(p.accounts.find((a) => a.name === '종합').kind === '예수금', '예수금 구분');
const lr = await (async () => {{ const {{ unzip, readXlsxRows, parseBanksaladLedger, analyzeLedger }} = await import('{os.getcwd()}/src/core.js'); return {{ parseBanksaladLedger, analyzeLedger }}; }})();
const led = lr.parseBanksaladLedger(r.ledgerRows);
ok(led.rows.length === 15 && led.rows[0].m === '2025-09', '뱅샐 가계부 내역 15건 읽기');
const A = lr.analyzeLedger(led.rows, {{ owner: '홍길동' }});
ok(A.stats.paired === 6, '내 계좌 간 이동 6건 짝짓기 ' + A.stats.paired);
ok(A.items.some((i) => i.kind === 'income' && i.suggest.includes('급여')), '이체로 잡힌 급여 → 수입·급여 추천');
ok(A.items.some((i) => i.kind === 'expense' && i.title.includes('보험')), '이체로 잡힌 보험료 → 지출 추천');
ok(A.items.some((i) => i.kind === 'uncat' && i.suggest.includes('카페')), '미분류 지출 가맹점 추천(카페)');
const s = snapshotSummary({{ ...p, month: '2026-11', exportedAt: r.exportedAt }}, {{ accounts: {{ '부동산|아파트': {{ share: 50 }} }}, manual: [{{ side: 'debt', name: '보증금', amount: 200000000, share: 50 }}] }});
ok(s.net === 1000000 + 730000 + 500000000 - 105000000 - 100000000, '순자산(지분 50%·수동 부채 반영) ' + s.net);
'''
f = os.path.join(d, 't.mjs'); open(f, 'w').write(js)
r = subprocess.run(['node', f]); raise SystemExit(r.returncode)
