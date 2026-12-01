# 가짜 키움 '잔고 및 거래 명세서' PDF 만들기 (개인 데이터 없음). 크롬으로 인쇄하고 qpdf로 비밀번호(900101)를 건다.
# 사용: python3 test/pdf_fixture.py <출력 폴더>
import os, subprocess, sys
from playwright.sync_api import sync_playwright

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
LINES = [
    '잔고 및 거래 명세서', '■ 계좌 정보 ( 2026-02-01 10:00:00 현재)', '계좌번호 11**-**34-56[위탁종합] 계좌명 홍*동', '대상기간 2026/01/01~2026/01/31 전체거래',
    '■ 예수금 현황', '예수금 1,090,000 미수금/미납대금 0',
    '■ 유가증권 잔고 현황', '거래소구분 종목명 수량 구분 만기일 대출일 평가금액', '거래소상장주식 가나전자 5 0 0 현금 6,000', '평가금액합계 6,000',
    '■ 거래내역 ※수량단위', '거래일자 종목명 수량 거래금액 수수료 변제/연체합 예수금', '통화 거래구분 단가 거래금액(외) 거래세및농특세 소득/주민세 예수금(외)',
    '2026/01/02 0 1,000,000 0 0 1,000,000', 'KRW 이체입금(지급결제) 0 0.00 0 0 0.00',
    '2026/01/05 가나전자 10 10,000 10 0 989,990', 'KRW 장내매수 1,000 0.00 0 0 0.00',
    '2026/01/06 가나전자 3 3,600 0 0 989,990', 'KRW 장내매도 1,200 0.00 0 0 0.00',
    '2026/01/06 가나전자 2 2,400 10 0 995,968', 'KRW 장내매도 1,200 0.00 12 0 0.00',
    '2026/01/20 가나전자 0 100,000 0 0 1,080,568', 'KRW 배당금입금 0 0.00 0 15,400 0.00',
    '2026/01/20 0 70 0 0 1,080,498', 'KRW 예탁금이용료이자세금출금 0 0.00 0 0 0.00',
    '2026/01/21 0 9,502 0 0 1,090,000', 'KRW 이체입금(지급결제) 0 0.00 0 0 0.00',
]
html = '<html><body style="font-family:\'Noto Sans CJK KR\',sans-serif;font-size:11px">' + ''.join(f'<div style="height:18px;white-space:pre">{l}</div>' for l in LINES) + '</body></html>'
plain = os.path.join(OUT, 'kiwoom_b.pdf')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(); pg.set_content(html); pg.pdf(path=plain, format='A4')
    b.close()
subprocess.run(['qpdf', '--encrypt', '900101', '900101', '256', '--', plain, os.path.join(OUT, 'kiwoom_b_enc.pdf')], check=True)
print(OUT)
