# 편한가계부 백업 읽기 진단: 표 이름 대소문자·이름이 달라도 거래 표 모양이면 읽고, 아니면 찾은 표 이름을 알려 준다
# 사용: python3 test/mm_diag.py <임시 폴더>
import os, sqlite3, subprocess, sys, json
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
def make(name, inout):
    f = os.path.join(OUT, name)
    if os.path.exists(f): os.remove(f)
    c = sqlite3.connect(f)
    c.executescript(f'''CREATE TABLE ASSETS (ID INTEGER PRIMARY KEY, NIC_NAME TEXT, uid TEXT);
    CREATE TABLE ZCATEGORY (ID INTEGER PRIMARY KEY, uid TEXT, NAME TEXT, TYPE INTEGER, pUid TEXT);
    CREATE TABLE {inout} (AID INTEGER PRIMARY KEY, uid TEXT, assetUid TEXT, ctgUid TEXT, toAssetUid TEXT, ZCONTENT TEXT, ZDATE TEXT, DO_TYPE TEXT, ZMONEY TEXT, AMOUNT_ACCOUNT REAL, ZDATA TEXT, IS_DEL INTEGER);''')
    c.execute("INSERT INTO ASSETS VALUES (1,'생활비통장','a1')"); c.execute("INSERT INTO ZCATEGORY VALUES (1,'c1','식비',1,'0')")
    c.execute(f"INSERT INTO {inout} VALUES (1,'u1','a1','c1','','점심','1764547200000','1','8000',8000,'',0)")
    c.commit(); c.close(); return f
cases = {'lower': make('a.mmbak', 'inoutcome'), 'renamed': make('b.mmbak', 'TXN_V2')}
other = os.path.join(OUT, 'c.mmbak')
if os.path.exists(other): os.remove(other)
c = sqlite3.connect(other); c.execute('CREATE TABLE FOO (A INTEGER)'); c.execute('CREATE TABLE BAR (B TEXT)'); c.commit(); c.close()
cases['other'] = other
# 아이폰(Core Data)판: 표·열 이름이 Z로 시작, 날짜는 2001-01-01 기준 초, 금액은 ZAMOUNT. 가상 데이터만 쓴다
ip = os.path.join(OUT, 'ios.mmbak')
if os.path.exists(ip): os.remove(ip)
c = sqlite3.connect(ip)
c.executescript('''CREATE TABLE ZASSET (Z_PK INTEGER PRIMARY KEY, ZUID TEXT, ZNICNAME TEXT);
CREATE TABLE ZCATEGORY (Z_PK INTEGER PRIMARY KEY, ZUID TEXT, ZPUID TEXT, ZNAME TEXT, ZDOTYPE INTEGER);
CREATE TABLE ZINOUTCOME (Z_PK INTEGER PRIMARY KEY, ZISDEL INTEGER, ZDATE REAL, ZAMOUNT REAL, ZAMOUNTACCOUNT REAL, ZCONTENT TEXT, ZDO_TYPE TEXT, ZASSETUID TEXT, ZTOASSETUID TEXT, ZCATEGORYUID TEXT, ZMEMO TEXT, ZUID TEXT);''')
c.execute("INSERT INTO ZASSET VALUES (1,'A1','생활비통장')"); c.execute("INSERT INTO ZASSET VALUES (2,'A2','저축통장')")
c.execute("INSERT INTO ZCATEGORY VALUES (1,'10','0','식비',1)"); c.execute("INSERT INTO ZCATEGORY VALUES (2,'11','10','외식',1)")
D = 1764547200 - 978307200  # 2025-12-01 09:00 KST
rows = [(1,0,D,8000,8000,'점심','1','A1','','11','','U1'),      # 지출
        (2,0,D+60,500000,500000,'월급','0','A1','','10','','U2'), # 수입
        (3,0,D+120,100000,100000,'적금','3','A1','A2','','','U3'),# 이체 출금
        (4,0,D+120,100000,100000,'적금','4','A2','A1','','','U4'),# 이체 입금(제외)
        (5,1,D+180,3000,3000,'삭제됨','1','A1','','10','','U5'),  # 삭제 표시(제외)
        (6,0,D+240,0,0,'잔액수정','7','A1','','','','U6')]       # 잔액 수정(제외)
c.executemany('INSERT INTO ZINOUTCOME VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', rows); c.commit(); c.close()
cases['ios'] = ip
js = f"""
import {{ readFile }} from 'fs/promises';
import {{ parseMoneyManagerBackup }} from '{ROOT}/src/sqlite.js';
const out = {{}};
for (const [k, f] of Object.entries({json.dumps(cases)})) {{ const r = parseMoneyManagerBackup(await readFile(f), f); out[k] = {{ ok: r.ok, n: r.transactions.length, error: r.error || '', tx: r.transactions.map((t) => [t.date, t.type, t.asset, t.category, t.subcategory, t.amount]) }}; }}
console.log(JSON.stringify(out));
"""
res = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', js], text=True))
fail = 0
def check(c, m):
    global fail; print(('ok   ' if c else 'FAIL ') + m); fail += 0 if c else 1
check(res['lower']['ok'] and res['lower']['n'] == 1, '표 이름이 소문자여도 읽는다')
check(res['renamed']['ok'] and res['renamed']['n'] == 1, '표 이름이 달라도 거래 표 모양(ZDATE·ZMONEY·DO_TYPE)이면 읽는다')
check(not res['other']['ok'] and 'FOO' in res['other']['error'] and 'BAR' in res['other']['error'], f"다른 형식이면 찾은 표 이름을 알려 준다: {res['other']['error'][:80]}")
t = res['ios']['tx']
check(res['ios']['ok'] and res['ios']['n'] == 3, f"아이폰판도 읽는다(지출·수입·이체지출 3건, 이체 입금·삭제·잔액수정 제외): {res['ios']['n']}건")
check(['2025-12-01T09:00:00', '지출', '생활비통장', '식비', '외식', 8000] in t, '아이폰판: 날짜(2001 기준 초)·계좌명·분류(부모/자식)·금액이 맞다')
check(['2025-12-01T09:02:00', '이체지출', '생활비통장', '저축통장', '미분류', 100000] in t, '아이폰판: 이체 출금은 받는 계좌를 분류로 쓴다')
sys.exit(1 if fail else 0)
