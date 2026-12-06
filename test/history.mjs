// 과거 잔액 복원·원가 기준 추정 순자산 점검 (가짜 데이터, 개인 데이터 없음). 사용: node test/history.mjs
// 가짜 가계를 2023-01~2026-11 동안 하루 단위로 굴려 '정답'을 만든 뒤, 스냅샷 2개와 내역만으로 복원한 값이 정답과 같은지 본다.
import { effectiveSnapshots, restoreBalances, estateHoldings, buildHistory, snapMisdated } from '../src/history.js';
import { snapshotSummary, depositShare } from '../src/core.js';
import { ledger, at, endOf, truthNW, S1, S2, estate } from './history_fixture.mjs';

let fail = 0;
const ok = (c, m) => { if (c) console.log(`ok   ${m}`); else { fail++; console.log(`FAIL ${m}`); } };
const eq = (a, b, m) => ok(Math.round(a) === Math.round(b), `${m} (${Math.round(a).toLocaleString()} / 기대 ${Math.round(b).toLocaleString()})`);

// ── 1. 계좌 잔액 복원 ──
console.log('\n[1] 계좌 잔액 복원');
const R = restoreBalances([S1, S2], ledger);
ok(R.ok && R.from === '2023-01' && R.to === '2026-10', `복원 범위 ${R.from}~${R.to}`);
ok(R.months.length === 45, `복원한 달 45개(스냅샷이 있는 2025-12·2026-11 제외): ${R.months.length}`);
let bad = 0;
for (const m of R.months) {
  const t = at(endOf(m.month))[1];
  for (const [k, name] of [['급여통장', '급여통장'], ['생활비통장', '생활비통장'], ['적금', '적금'], ['마이너스', '마이너스']]) if (k in m.bal && Math.round(m.bal[k]) !== Math.round(t[name])) bad++;
}
ok(bad === 0, '모든 달·계좌의 월말 잔액이 정답과 같음');
ok(R.months.find((m) => m.month === '2025-11').anchor === '2025-12' && R.months.find((m) => m.month === '2026-01').anchor === '2026-11', '달마다 바로 뒤 스냅샷을 기준으로 삼음');
ok(R.accounts.find((a) => a.name === '주택청약').method === 'static' && R.accounts.find((a) => a.name === '급여통장').method === 'ledger', '내역 없는 계좌는 현재 값 그대로 표시');
ok(R.unmatched.some((u) => u.name === '체크카드' && u.kind === '카드') && R.unmatched.some((u) => u.name === '옛통장' && u.kind === '뱅샐 자산 목록에 없음'), '카드·지금 없는 계좌는 제외 목록에');
ok(R.checks.length === 1 && R.checks[0].abs === 0 && R.checks[0].rows.length === 4, `스냅샷 간 검증 오차 0원 (${R.checks[0]?.rows.length}개 계좌)`);
eq(R.months.find((m) => m.month === '2023-01').flowAfter.투자, at('2025-12-20T10:00')[3] - 500_000, '은행→증권 이체 인식(2023-01 이후 누적)');

// 내역 한 줄이 빠지면 검증 오차로 드러난다
const R2 = restoreBalances([S1, S2], ledger.filter((r) => !(r.d === '2026-05-25T19:30')));
ok(R2.checks[0].abs >= 1_000_000 && R2.checks[0].rows[0].name === '생활비 통장', `빠진 내역은 검증 오차로 표시 (${Math.round(R2.checks[0].abs).toLocaleString()}원, ${R2.checks[0].rows[0].name})`);
ok(R.negatives.length === 0, '정상 내역에서는 음수 잔액 경고 없음');
// 계좌에서 나간 돈(체크카드 결제 등)의 내역이 통째로 빠지면 과거 잔액이 음수로 내려가 경고한다
const R6 = restoreBalances([S2], ledger.filter((r) => !(r.p === '생활비통장' && r.a < 0)));
ok(R6.negatives.length === 1 && R6.negatives[0].name === '생활비 통장' && R6.accounts.find((a) => a.name === '생활비 통장').negative, `내역 누락으로 복원 잔액이 음수가 되면 경고 (${R6.negatives[0]?.name} ${Math.round(R6.negatives[0]?.min).toLocaleString()}원)`);
// 보험료·국민연금은 투자·연금 이체로 보지 않는다
const extra = [{ id: 'x1', d: '2026-10-05T09:00', m: '2026-10', t: '이체', c: '미분류', s: '미분류', n: '미래에셋생명 보험료', a: -70_000, p: '급여통장' }, { id: 'x2', d: '2026-10-06T09:00', m: '2026-10', t: '이체', c: '미분류', s: '미분류', n: '국민연금', a: -90_000, p: '급여통장' }];
const R7 = restoreBalances([S2], [...ledger, ...extra]);
const R7b = restoreBalances([S2], ledger);
ok(R7.months.find((m) => m.month === '2026-09').flowAfter.투자 === R7b.months.find((m) => m.month === '2026-09').flowAfter.투자 && R7.months.find((m) => m.month === '2026-09').flowAfter.연금 === R7b.months.find((m) => m.month === '2026-09').flowAfter.연금, '보험료(○○생명)·국민연금 납부는 투자·연금 이체로 세지 않음');
// 중간 달 내역이 통째로 없으면 그 앞은 복원하지 않는다
const R3 = restoreBalances([S1, S2], ledger.filter((r) => r.m !== '2024-03'));
ok(R3.from === '2024-04' && R3.gap === '2024-03' && /2024\.03/.test(R3.stop), `내역이 끊긴 달 앞은 복원 안 함 (${R3.from}~, ${R3.stop})`);
// 잔액 시점까지 내역이 이어지지 않으면 복원하지 않는다
const R4 = restoreBalances([S2], ledger.filter((r) => r.m <= '2025-12'));
ok(!R4.ok && /2026\.11 내역이 없습니다/.test(R4.stop), `잔액 시점과 내역이 이어지지 않으면 복원 안 함 (${R4.stop})`);
// 스냅샷 하나만 있어도 복원(검증은 없음)
const R5 = restoreBalances([S2], ledger);
ok(R5.ok && R5.months.length === 46 && R5.checks.length === 0 && R5.from === '2023-01', `스냅샷 1개: 46개월 복원, 검증 없음`);

// ── 2. 기준월이 어긋난 스냅샷 ──
console.log('\n[2] 기준월이 어긋난 스냅샷');
const wrong = { ...S2, id: 'x', month: '2025-12' };   // 2026-11-29에 내보낸 잔액을 2025-12로 저장한 경우
const E = effectiveSnapshots([wrong, S2]);
ok(snapMisdated(wrong) && !snapMisdated(S2) && !snapMisdated({ ...S2, month: '2026-10' }), '내보낸 달과 두 달 이상 어긋나면 표시(한 달 차이는 허용)');
ok(E.list.length === 1 && E.list[0].month === '2026-11' && E.fixed.length === 1 && E.fixed[0].label === '2025-12', '어긋난 스냅샷은 내보낸 달로 바로잡아 하나로 합침');
const E2 = effectiveSnapshots([wrong]);
ok(E2.list[0].month === '2026-11' && E2.list[0].labelMonth === '2025-12', '하나뿐이면 내보낸 달로 옮김');

// ── 3. 부동산 이력 ──
console.log('\n[3] 부동산 이력 → 보유 기간·보증금·대출');
const H = estateHoldings([], estate.events);
const h = (n) => H.find((x) => x.name.includes(n));
ok(h('가람').kind === 'own' && h('가람').to === '2024-08-20' && h('가람').cost === 420_000_000 && h('가람').loans[0].amount === 300_000_000 && h('가람').loans[0].to === '2024-08-20', '옛집: 매입가·매도일·주담대 3억(매도일에 끝)');
ok(h('새봄').kind === 'lease' && h('새봄').to === '2025-04-15' && h('새봄').loans[0].amount === 320_000_000, '임시 전세: 낸 보증금 4억·전세대출 3.2억(이사일에 끝)');
ok(h('한빛').deposits.length === 2 && h('한빛').deposits[1].amount === 750_000_000 && !h('한빛').loans.length, '새집: 받은 보증금 7억 → 7.5억, 대출 표기 없음');
ok(h('참마루').kind === 'lease' && !h('참마루').to && h('참마루').loans[0].amount === 150_000_000, '현재 거주: 낸 보증금·대출 1.5억');

// ── 4. 원가 기준 추정 순자산 ──
console.log('\n[4] 원가 기준 추정 순자산 = 정답(기초 순자산 + 누적 소득 − 지출 + 실현 차익)');
const cfg = { accounts: {}, manual: [] };
const deposits = [{ side: 'debt', name: '한빛 푸른채 84㎡ 받은 보증금', amount: 750_000_000, share: 100, estate: true }];
const list = [S1, S2].map((s) => ({ snap: s, sum: snapshotSummary(s, { ...cfg, manual: deposits }) }));
const B = buildHistory({ list, ledger, cfg, estate });
ok(B.points.length === 47 && B.points[0].month === '2023-01' && B.points.at(-1).month === '2026-11', `월별 점 47개 (${B.points[0].month}~${B.points.at(-1).month})`);
let diff = 0, worst = '';
for (const p of B.points) {
  const t = p.est ? endOf(p.month) : p.snap.exportedAt.slice(0, 16);
  const d = Math.abs(p.cost.net - truthNW(t));
  if (d > diff) { diff = d; worst = p.month; }
}
ok(diff < 1, `모든 달의 원가 기준 순자산이 정답과 같음 (최대 차이 ${Math.round(diff)}원${worst ? ` · ${worst}` : ''})`);
const P = (m) => B.points.find((p) => p.month === m);
const dv = (m, name) => P(m).cost.detail.filter((x) => x.name.includes(name)).reduce((s, x) => s + (x.side === 'debt' ? -x.value : x.value), 0);
eq(dv('2023-06', '가람'), 420_000_000 - 300_000_000, '2023-06 옛집: 매입가 4.2억 − 주담대 3억');
eq(dv('2024-08', '가람'), 0, '2024-08 옛집: 매도 후 없음');
eq(dv('2024-08', '새봄'), 400_000_000 - 320_000_000, '2024-08 임시 전세: 낸 보증금 4억 − 전세대출 3.2억');
eq(dv('2024-08', '푸른채'), 0, '2024-08 새집: 매수 전이라 없음');
eq(dv('2024-10', '푸른채'), 1_200_000_000 - 700_000_000, '2024-10 새집: 매입가 12억 − 받은 보증금 7억');
eq(dv('2026-10', '푸른채'), 1_200_000_000 - 750_000_000, '2026-10 새집: 받은 보증금 7.5억으로 갱신');
eq(dv('2025-03', '전세대출'), -320_000_000, '2025-03 전세대출: 임시 전세 3.2억만(현재 1.5억 대출은 신규 전)');
eq(dv('2025-05', '전세대출'), -150_000_000, '2025-05 전세대출: 현재 대출 1.5억(한 번만 셈)');
eq(dv('2025-05', '마이너스'), 0, '2025-05 마이너스통장: 쓰기 전이라 0');
eq(dv('2025-07', '마이너스'), -30_000_000, '2025-07 마이너스통장: 3,000만 부채');
eq(dv('2026-04', '마이너스'), -20_000_000, '2026-04 마이너스통장: 1,000만 갚아 2,000만');
eq(P('2023-01').cost.groups.투자, 500_000, '2023-01 투자: 그때까지 넣은 원금 50만');
eq(P('2023-01').cost.groups.연금, 200_000, '2023-01 연금: 그때까지 납입 20만');
// 실제 스냅샷 달: 시세 기준(실제)과 원가 기준의 차이 = 부동산 평가차익 + 주식 평가손익
const last = P('2026-11');
eq(last.sum.net - last.cost.net, 1_800_000_000 - 1_200_000_000 - at('2026-11-29T20:30')[3] * 0.2, '2026-11 시세 기준 − 원가 기준 = 부동산 평가차익 − 주식 평가손실');
ok(!last.est && P('2026-10').est && P('2025-12').est === false, '스냅샷이 있는 달은 실제, 나머지는 추정으로 표시');
// 증권사 PDF의 외부 순입금이 뱅샐 내역에서 찾은 것보다 크면 그 값을 쓴다(본인 이름으로만 적혀 놓친 이체 보완)
const B2 = buildHistory({ list, ledger, cfg, estate, investFlows: { '2026-10': 3_500_000, '2026-09': 100_000 } });
eq(B2.points.find((p) => p.month === '2026-09').cost.groups.투자, P('2026-09').cost.groups.투자 - 3_000_000, '증권사 PDF 순입금(350만)이 뱅샐 내역(50만)보다 크면 그 달은 PDF 값 사용, 작으면(10만) 뱅샐 값 유지');
// 이력이 없으면 부동산·대출은 현재 값 그대로(원가 기준이 아님을 표시)
const B0 = buildHistory({ list, ledger, cfg: { ...cfg, manual: deposits }, estate: {} });
ok(B0.points[0].cost.detail.some((x) => x.name === '푸른채' && /이력 없음/.test(x.how)) && Math.round(B0.points.at(-1).cost.groups.부동산) === 2_050_000_000, '거래 이력이 없으면 부동산은 현재 값 그대로');

// ── 받은 보증금은 그 집 시세의 지분을 따른다 ──
console.log('\n[지분] 공동명의 집의 받은 보증금');
const cfg50 = { accounts: { '부동산|푸른채': { share: 50 } }, manual: [] };
const prop = { name: '한빛 푸른채 84㎡', bsName: '푸른채', tenantDeposit: 750_000_000 };
ok(depositShare(prop, S2.accounts, cfg50) === 50, '시세 지분 50% → 보증금도 50%');
ok(depositShare(prop, S2.accounts, { ...cfg50, depShare: { '한빛 푸른채 84㎡': 30 } }) === 30, '설정에서 직접 정하면 그 값(30%)');
ok(depositShare(prop, S2.accounts, cfg) === 100, '지분 보정이 없으면 100%');
const H50 = buildHistory({ list: [S1, S2].map((s) => ({ snap: s, sum: snapshotSummary(s, cfg50) })), ledger, cfg: cfg50, estate: { ...estate, props: [prop] } });
const d50 = H50.points.find((p) => p.month === '2025-06').cost.detail.find((x) => /받은 보증금/.test(x.name));
eq(d50.value, 350_000_000, '추정 달(2025-06) 받은 보증금 7억 × 지분 50%');
const r50 = H50.points.find((p) => p.month === '2025-06').cost.detail.find((x) => x.group === '부동산' && /푸른채/.test(x.name));
eq(r50.value, 600_000_000, '같은 달 부동산(매입가 12억) × 지분 50%');

console.log(fail ? `\n실패 ${fail}건` : '\n모두 통과');
process.exit(fail ? 1 : 0);
