// 가짜 가계(개인 데이터 없음): 2023-01~2026-11 동안 급여·생활비·적금·투자·연금 이체와 부동산 거래를 하루 단위로 굴려 '정답'을 만든다.
// test/history.mjs(계산 점검)와 test/history_e2e.py(화면 점검)가 함께 쓴다. 직접 실행하면 JSON으로 내보낸다: node test/history_fixture.mjs <out.json>
import { parseEstateEvents } from '../src/core.js';
import { writeFile } from 'node:fs/promises';

const pad = (n) => String(n).padStart(2, '0');
export const endOf = (ym) => `${ym}-${pad(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate())}T23:59`;
export const ledger = [];
const bal = { 급여통장: 200_000_000, 생활비통장: 1_000_000, 적금: 0, 마이너스: 0 };
const hist = [];   // [d, {계좌 잔액 사본}, 누적 소득−지출, 누적 투자, 누적 연금]
let earned = 0, inv = 0, pen = 0, seq = 0;
const row = (d, t, c, n, a, p) => { ledger.push({ id: `r${seq++}`, d, m: d.slice(0, 7), t, c, s: '미분류', n, a, p }); if (p in bal) bal[p] += a; hist.push([d, { ...bal }, earned, inv, pen]); };
export const months = [];
for (let y = 2023; y <= 2026; y++) for (let m = 1; m <= (y === 2026 ? 11 : 12); m++) months.push(`${y}-${pad(m)}`);
// 부동산 거래에 따른 통장 입출금(모두 지어낸 값): 임시 전세 입주, 옛집 매도, 새집 매수(전세 끼고), 이사 정산, 세입자 전세 증액
const events = { '2024-07': [['25T10:00', -80_000_000, '새봄타운 전세 잔금']], '2024-08': [['20T10:00', 660_000_000, '가람마을 매도 잔금']], '2024-09': [['10T10:00', -500_000_000, '푸른채 매수 잔금']],
  '2025-04': [['15T10:00', -20_000_000, '이사 정산']], '2026-09': [['15T10:00', 50_000_000, '전세 증액분']] };
for (const ym of months) {
  const i = months.indexOf(ym);
  for (const [dd, amt, n] of events[ym] || []) { if (ym === '2024-08') earned += 540_000_000; /* 옛집 매도 차익(9.6억 − 4.2억) */ row(`${ym}-${dd}`, '이체', '미분류', n, amt, '급여통장'); }
  if (ym === '2025-06') { row(`${ym}-10T09:00`, '이체', '미분류', '홍길동', -30_000_000, '마이너스'); row(`${ym}-10T09:01`, '이체', '미분류', '홍길동', 30_000_000, '급여통장'); }
  if (ym === '2026-03') { row(`${ym}-10T09:00`, '이체', '미분류', '홍길동', -10_000_000, '급여통장'); row(`${ym}-10T09:01`, '이체', '미분류', '홍길동', 10_000_000, '마이너스'); }
  earned += 4_000_000; row(`${ym}-20T09:00`, '이체', '저축', '가상회사', 4_000_000, '급여통장');             // 급여(뱅샐은 이체로 분류)
  row(`${ym}-21T09:00`, '이체', '미분류', '홍길동', -1_500_000, '급여통장'); row(`${ym}-21T09:02`, '이체', '미분류', '홍길동', 1_500_000, '생활비통장');
  row(`${ym}-22T09:00`, '이체', '저축', '적금', -300_000, '급여통장'); row(`${ym}-22T09:00`, '이체', '저축', '적금', 300_000, '적금');
  inv += 500_000; row(`${ym}-23T09:00`, '이체', '미분류', '키움증권 홍길동', -500_000, '급여통장');
  pen += 200_000; row(`${ym}-24T09:00`, '이체', '미분류', '연금저축 자동이체', -200_000, '급여통장');
  const spend = 1_000_000 + (i % 5) * 37_000;
  earned -= spend; row(`${ym}-25T19:30`, '지출', '생활', '마트', -spend, '생활비통장');
  row(`${ym}-26T12:00`, '지출', '식사', '식당', -50_000, '체크카드');                                          // 카드: 복원 대상 아님
  if (i < 6) row(`${ym}-27T12:00`, '이체', '미분류', '옛통장 정리', -100_000, '옛통장');                       // 지금은 없는 계좌
}
export const at = (t) => [...hist].reverse().find((h) => h[0] <= t);
const OPEN_NW = 200_000_000 + 1_000_000 + 6_000_000 + 420_000_000 - 300_000_000;   // 은행 + 청약(내역 없음) + 옛집 매입가 − 주담대
export const truthNW = (t) => OPEN_NW + at(t)[2];

export const snapAt = (t, month) => {
  const [, b, , i, p] = at(t);
  const accounts = [
    { side: 'asset', bsGroup: '자유입출금 자산', group: '현금성', name: '급여통장', amount: b.급여통장 },
    { side: 'asset', bsGroup: '자유입출금 자산', group: '현금성', name: '생활비 통장', amount: b.생활비통장 },   // 이름의 띄어쓰기가 달라도 맞춘다
    { side: 'asset', bsGroup: '저축성 자산', group: '저축', name: '적금', amount: b.적금 },
    { side: 'asset', bsGroup: '저축성 자산', group: '저축', name: '주택청약', amount: 6_000_000 },
    { side: 'asset', bsGroup: '투자성 자산', group: '투자', name: '가상전자', amount: i * 0.8, kind: '종목' },
    { side: 'asset', bsGroup: '연금 자산', group: '연금', name: '연금저축', amount: p },
    { side: 'asset', bsGroup: '부동산', group: '부동산', name: '푸른채', amount: 1_800_000_000 },
    { side: 'asset', bsGroup: '부동산', group: '부동산', name: '참마루 보증금', amount: 250_000_000 },
    { side: 'debt', bsGroup: '장기대출', group: '부채', name: '전세대출', amount: 150_000_000 },
  ];
  if (b.마이너스 < 0) {
    accounts.push({ side: 'asset', bsGroup: '자유입출금 자산', group: '현금성', name: '마이너스', amount: b.마이너스, dup: '부채의 마이너스통장과 같은 금액 — 한 번만 셈' });
    accounts.push({ side: 'debt', bsGroup: '단기대출', group: '부채', name: '가상은행 마이너스 통장', amount: -b.마이너스 });
  }
  return { id: month, month, exportedAt: `${t}:00`, source: 'test', accounts, holdings: [{ kind: '주식', broker: '가상증권', name: '가상전자', principal: i, value: i * 0.8 }],
    loans: [{ kind: '은행 대출', lender: '가상은행', name: '전세대출', principal: 150_000_000, balance: 150_000_000, rate: 4.5, opened: '2025-04-15', maturity: '2027-04-15' }], insurance: [] };
};
export const S1 = snapAt('2025-12-20T10:00', '2025-12'), S2 = snapAt('2026-11-29T20:30', '2026-11');
export const ESTATE_TEXT = `
2021-05-10 | 가람마을 3단지 59㎡ | 잔금 | 420000000 | 청약 당첨·입주, 주담대 3억
2024-07-25 | 새봄타운 59㎡ | 전세 계약 | 400000000 | 거주 전세 입주, 전세대출 3.2억
2024-08-20 | 가람마을 3단지 59㎡ | 매도 | 960000000 | 양도세 비과세, 주담대 3억 상환 후 6.6억 회수
2024-09-10 | 한빛 푸른채 84㎡ | 매수 | 1200000000 | 5:5 공동명의, 갭투자 5억
2024-09-10 | 한빛 푸른채 84㎡ | 전세 계약 | 700000000 | 세입자 전세 임대 시작 (받은 보증금)
2025-04-15 | 솔내 참마루 84㎡ | 전세 계약 | 250000000 | 보증금 2.5억 + 월세 100만, 대출 1.5억(이자 월 50만), 새봄타운에서 이사
2026-09-15 | 한빛 푸른채 84㎡ | 갱신 | 750000000 | 세입자 갱신청구권 사용, +5,000만`;
export const estate = { props: [], events: parseEstateEvents(ESTATE_TEXT).rows };


// 화면 점검용: 편한가계부(급여·지출)와 뱅샐 ZIP을 만들 재료
if (process.argv[1]?.endsWith('history_fixture.mjs') && process.argv[2]) {
  const income = months.map((ym) => ({ d: `${ym}-20T09:00:00+09:00`, amount: 4_000_000 }));
  const spend = ledger.filter((r) => r.t === '지출' && r.p === '생활비통장').map((r) => ({ d: `${r.d}:00+09:00`, amount: -r.a }));
  await writeFile(process.argv[2], JSON.stringify({ ledger, snap: S2, snapMid: snapAt('2026-06-30T12:00', '2026-06'), income, spend, estate: ESTATE_TEXT.trim(), gain: 540_000_000,
    truth: { first: truthNW(endOf('2023-01')), last: truthNW('2026-11-29T20:30'), salaryAcct: Object.fromEntries(['2023-12', '2024-12', '2025-12'].map((m) => [m, at(endOf(m))[1].급여통장])) } }));
}
