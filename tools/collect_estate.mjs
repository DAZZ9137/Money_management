// 국토교통부 아파트 실거래가 Open API(data.go.kr) → data/estate.json (GitHub Actions에서 매일 실행)
// 필요한 것: 시크릿 MOLIT_API_KEY(일반 인증키), ESTATE_WATCH(관심 단지 JSON 배열)
//   ESTATE_WATCH 예: [{"id":"a1","lawd":"11440","apt":"마곡엠밸리9단지","area":59.9,"tol":1.5}]
//   lawd=시군구 코드 5자리, apt=단지명 일부, area=전용면적(㎡), tol=면적 허용 오차(기본 1.0)
// 공개 저장소에 올라가므로 출력에는 id·단지명·거래 내역만 담고, 사용자의 보유 지분·금액은 담지 않습니다.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const OUT = process.argv[2] || 'data/estate.json';
const BASE = 'https://apis.data.go.kr/1613000';
const EP = { trade: 'RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev', rent: 'RTMSDataSvcAptRent/getRTMSDataSvcAptRent' };
const MONTHS = 24;

const tag = (x, k) => { const m = x.match(new RegExp(`<${k}>\\s*([\\s\\S]*?)\\s*</${k}>`)); return m ? m[1].trim() : ''; };
const num = (s) => Number(String(s || '').replace(/[,\s]/g, '')) || 0;
export function parseItems(xml, kind) {
  const code = tag(xml, 'resultCode');
  if (code && !['00', '000'].includes(code)) throw new Error(`API 오류 ${code}: ${tag(xml, 'resultMsg')}`);
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const b = m[1];
    const date = `${tag(b, 'dealYear')}-${String(tag(b, 'dealMonth')).padStart(2, '0')}-${String(tag(b, 'dealDay')).padStart(2, '0')}`;
    const o = { date, apt: tag(b, 'aptNm'), area: Number(tag(b, 'excluUseAr')) || 0, floor: num(tag(b, 'floor')), dong: tag(b, 'umdNm') };
    if (kind === 'trade') { o.price = num(tag(b, 'dealAmount')) * 10000; o.canceled = tag(b, 'cdealType') === 'O'; }
    else { o.deposit = num(tag(b, 'deposit')) * 10000; o.rent = num(tag(b, 'monthlyRent')) * 10000; }
    return o;
  }).filter((r) => /^\d{4}-\d\d-\d\d$/.test(r.date));
}
export const matches = (r, w) => r.apt.replace(/\s/g, '').includes(String(w.apt).replace(/\s/g, '')) && Math.abs(r.area - w.area) <= (w.tol ?? 1);
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
export function summarize(trades, rents) {
  const t = trades.filter((x) => !x.canceled).sort((a, b) => b.date.localeCompare(a.date));
  const r = rents.sort((a, b) => b.date.localeCompare(a.date));
  const recent = t.slice(0, 5).map((x) => x.price);
  const jeonse = r.filter((x) => !x.rent);
  return {
    trades: t.slice(0, 20), rents: r.slice(0, 20),
    lastTrade: t[0] || null, avg5: recent.length ? Math.round(recent.reduce((s, v) => s + v, 0) / recent.length) : 0, median5: median(recent),
    lastJeonse: jeonse[0] || null, jeonseMedian5: median(jeonse.slice(0, 5).map((x) => x.deposit)),
  };
}
const ym = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
async function fetchMonth(key, kind, lawd, ymd) {
  const url = `${BASE}/${EP[kind]}?serviceKey=${encodeURIComponent(key)}&LAWD_CD=${lawd}&DEAL_YMD=${ymd}&pageNo=1&numOfRows=1000`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseItems(await res.text(), kind);
}
async function main() {
  const key = process.env.MOLIT_API_KEY || '';
  let watch = [];
  try { watch = JSON.parse(process.env.ESTATE_WATCH || '[]'); } catch { throw new Error('ESTATE_WATCH가 올바른 JSON이 아닙니다'); }
  if (!key || !watch.length) { console.log('MOLIT_API_KEY 또는 ESTATE_WATCH가 없어 건너뜁니다.'); return; }
  let prev = {};
  try { prev = JSON.parse(await readFile(OUT, 'utf8')).items || {}; } catch { /* 첫 실행 */ }
  const items = { ...prev };
  const now = new Date(Date.now() + 9 * 3600e3);
  const months = Array.from({ length: MONTHS }, (_, i) => ym(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  const cache = new Map();
  for (const w of watch) {
    try {
      const got = { trade: [], rent: [] };
      for (const kind of ['trade', 'rent']) {
        for (const m of months) {
          const k = `${kind}|${w.lawd}|${m}`;
          if (!cache.has(k)) cache.set(k, await fetchMonth(key, kind, w.lawd, m));
          got[kind].push(...cache.get(k).filter((r) => matches(r, w)));
        }
      }
      items[w.id] = { apt: w.apt, area: w.area, lawd: w.lawd, ...summarize(got.trade, got.rent), updated: now.toISOString().slice(0, 10), error: '' };
    } catch (e) { items[w.id] = { ...(prev[w.id] || { apt: w.apt, area: w.area, lawd: w.lawd }), error: String(e.message || e) }; console.error(w.id, e.message); }
  }
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify({ updated: now.toISOString(), items }, null, 1));
  console.log('완료', Object.keys(items).length, '개 단지');
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
