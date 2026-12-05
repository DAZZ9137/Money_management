// 시장 지표 일봉 종가 수집 → data/market.json (GitHub Actions에서 평일 매일 실행)
// 1순위 Yahoo Finance, 국내 지수는 실패 시 네이버 증권으로 보완. 실패한 항목은 이전 값을 유지하고 error만 기록합니다.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const OUT = process.argv[2] || 'data/market.json';
const YEARS = 10;
const ITEMS = [
  ['^KS11', 'KOSPI', '국내', '', 'KOSPI'],
  ['^KS200', '코스피 200', '국내', '', 'KPI200'],
  ['^KQ11', 'KOSDAQ', '국내', '', 'KOSDAQ'],
  ['^KQ150', '코스닥 150', '국내', '', 'KQ150|KOSDAQ150|KSQ150'],
  ['^GSPC', 'S&P 500', '해외', ''],
  ['^IXIC', '나스닥 종합', '해외', ''],
  ['^NDX', '나스닥 100', '해외', ''],
  ['^DJI', '다우존스', '해외', ''],
  ['^SOX', '필라델피아 반도체', '해외', ''],
  ['^VIX', 'VIX (변동성 지수)', '해외', ''],
  ['^N225', '닛케이 225', '해외', ''],
  ['^HSI', '항셍', '해외', ''],
  ['BTC-KRW', '비트코인(원)', '가상자산', '원'],
  ['ETH-KRW', '이더리움(원)', '가상자산', '원'],
  ['XRP-KRW', 'XRP(원)', '가상자산', '원'],
  ['SOL-KRW', '솔라나(원)', '가상자산', '원'],
  ['KRW=X', '원/달러 환율', '환율·원자재', '원'],
  ['CL=F', 'WTI 원유', '환율·원자재', '$'],
  ['GC=F', '금 선물', '환율·원자재', '$'],
  ['^TNX', '미국 10년 국채 금리', '환율·원자재', '%'],
];
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; market-collector)' };
const day = (t) => new Date(t * 1000 + 9 * 3600e3).toISOString().slice(0, 10);

export function parseYahoo(js) {
  const r = js?.chart?.result?.[0];
  if (!r) throw new Error(js?.chart?.error?.description || 'Yahoo 응답 없음');
  const ts = r.timestamp || [], cl = r.indicators?.quote?.[0]?.close || [];
  const m = new Map();
  ts.forEach((t, i) => { if (cl[i] != null && isFinite(cl[i])) m.set(day(t), Math.round(cl[i] * 1e4) / 1e4); });
  return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}
async function yahoo(sym) {
  for (const host of ['query1', 'query2']) {
    try {
      const res = await fetch(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${YEARS}y&interval=1d`, { headers: UA });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const s = parseYahoo(await res.json());
      if (s.length) return s;
      throw new Error('데이터 없음');
    } catch (e) { if (host === 'query2') throw e; }
  }
}
export function parseNaver(rows) {
  return rows.map((r) => [String(r.localTradedAt).slice(0, 10), Number(String(r.closePrice).replace(/,/g, ''))]).filter((p) => /^\d{4}-\d\d-\d\d$/.test(p[0]) && isFinite(p[1]));
}
async function naver(code, pages = 3) {
  const all = [];
  for (let p = 1; p <= pages; p++) {
    const res = await fetch(`https://m.stock.naver.com/api/index/${code}/price?pageSize=60&page=${p}`, { headers: UA });
    if (!res.ok) throw new Error(`네이버 HTTP ${res.status}`);
    const js = await res.json();
    if (!Array.isArray(js) || !js.length) break;
    all.push(...parseNaver(js));
  }
  if (!all.length) throw new Error('네이버 데이터 없음');
  return all.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}
const merge = (old, fresh) => { const m = new Map(old || []); for (const [d, v] of fresh) m.set(d, v); return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)); };

async function main() {
  let prev = {};
  try { prev = JSON.parse(await readFile(OUT, 'utf8')).items || {}; } catch { /* 첫 실행 */ }
  const items = {};
  for (const [sym, name, group, unit, naverCode] of ITEMS) {
    const old = prev[sym]?.series || [];
    let series = null, error = null;
    try { series = await yahoo(sym); } catch (e) { error = `Yahoo: ${e.message}`; }
    // Yahoo가 없거나 몇 개만 주면(예: 코스피 200) 네이버로 보완. 처음이면 10년치(40쪽)를 받는다
    if ((!series || series.length < 30) && naverCode) {
      for (const code of naverCode.split('|')) {
        try { series = await naver(code, old.length > 30 ? 3 : 40); error = null; break; } catch (e) { error = `${error || 'Yahoo 자료 부족'} / ${code}: ${e.message}`; }
      }
    }
    const merged = series ? merge(old, series) : old;
    items[sym] = { name, group, unit, series: merged, last: merged.at(-1) || null, prev: merged.at(-2) || null, ...(error ? { error } : {}) };
    console.log(sym, name, merged.length, '개', error ? `실패: ${error}` : 'OK');
  }
  const ok = Object.values(items).filter((i) => i.series.length && !i.error).length;
  if (!ok) { console.error('모든 항목 수집 실패'); process.exit(1); }
  await mkdir(OUT.replace(/\/[^/]*$/, '') || '.', { recursive: true });
  await writeFile(OUT, JSON.stringify({ fetchedAt: new Date().toISOString(), source: 'Yahoo Finance·네이버 증권', items }));
}
if (process.argv[1]?.endsWith('collect_market.mjs')) main();
