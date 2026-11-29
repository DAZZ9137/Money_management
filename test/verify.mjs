// 편한가계부 엑셀을 core로 읽어 기존 프로그램의 monthly_cashflow.csv와 비교한다.
// 사용: node test/verify.mjs <transactions 폴더> <monthly_cashflow.csv> <transactions.json>
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { readXlsxRows, parseTransactions, planImport, monthlyCashflow, dataCheck } from '../src/core.js';

const [dir, csvPath, jsonPath, ...nonIncomeArgs] = process.argv.slice(2);
// 기존 코드가 소득에서 따로 뺀 입금이 있으면 '월:금액'으로 넘긴다 (예: 2026-01:1000000)
const nonIncome = nonIncomeArgs.map((a) => { const [m, amt] = a.split(':'); return { month: m, amount: +amt }; });
const files = (await readdir(dir)).filter((f) => f.endsWith('.xlsx')).sort();
const parsed = [];
for (const f of files) {
  const buf = await readFile(path.join(dir, f));
  const { sheetName, rows } = await readXlsxRows(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const r = parseTransactions(rows, f);
  if (!r.ok) throw new Error(`${f}: ${r.error}`);
  parsed.push({ name: f, lastModified: (await stat(path.join(dir, f))).mtimeMs, transactions: r.transactions });
  console.log(`${f} [${sheetName}] 거래 ${r.transactions.length}건, 건너뜀 ${r.skipped}`);
}
const plan = planImport([], parsed);
console.log(`\n합계 ${plan.merged.length}건, 중복 제거 ${plan.duplicatesRemoved}건, 월 ${plan.months.join(', ')}, 충돌 ${plan.conflicts.length}`);

// 앱에서는 '소득 아님' 표시로 처리
const flags = {};
for (const t of plan.merged) {
  if (t.type === '수입' && nonIncome.some((n) => n.month === t.month && n.amount === t.amount)) flags[t.id] = { nonIncome: true };
}
console.log(`소득 아님 표시: ${Object.keys(flags).length}건`);

const ours = monthlyCashflow(plan.merged, flags);
const csv = (await readFile(csvPath, 'utf8')).replace(/^﻿/, '').trim().split('\n');
const head = csv[0].split(',');
const ref = csv.slice(1).map((l) => Object.fromEntries(l.split(',').map((v, i) => [head[i], v])));
let fail = 0;
console.log('\n월       수입(앱/현행)            지출(앱/현행)            이체(앱/현행)');
for (const r of ref) {
  const o = ours.find((x) => x.month === r.month) || {};
  const ok = Math.round(o.income) === Math.round(+r.income) && Math.round(o.expense) === Math.round(+r.expense) && Math.round(o.transfer) === Math.round(+r.transfer);
  if (!ok) fail++;
  console.log(`${r.month}  ${o.income}/${+r.income}  ${o.expense}/${+r.expense}  ${o.transfer}/${+r.transfer}  ${ok ? 'OK' : '불일치'}`);
}
const refTx = JSON.parse(await readFile(jsonPath, 'utf8'));
console.log(`\n거래 건수: 앱 ${plan.merged.length} / 현행 ${refTx.length}`);
const dc = dataCheck(plan.merged);
console.log(`계좌 ${dc.accounts.length}개, 미분류 지출 ${dc.unclassified.length}건, 누락 월 ${dc.gaps.length ? dc.gaps.join(', ') : '없음'}`);
console.log(fail === 0 && plan.merged.length === refTx.length ? '\n검증 통과' : `\n검증 실패: ${fail}개월 불일치`);
process.exit(fail === 0 && plan.merged.length === refTx.length ? 0 : 1);
