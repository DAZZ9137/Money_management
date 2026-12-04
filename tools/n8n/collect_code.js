// n8n Code 노드 「실거래 수집·저장」 (Run Once for All Items)
// 앞 노드 「설정」에서 serviceKey · githubToken · watch(앱에서 복사한 관심 단지 JSON) · months 를 받는다.
// 1) 국토부 실거래가(매매·전월세)를 최근 N개월 받아 단지·면적으로 거른다  2) 앱이 읽는 data/estate.json 형식으로 정리
// 3) GitHub 저장소의 data/estate.json 을 새 내용으로 바꾼다(커밋 1개).
const cfg = $input.first().json;
const key = String(cfg.serviceKey || '').trim();
const token = String(cfg.githubToken || '').trim();
const repo = String(cfg.repo || 'DAZZ9137/Money_management').trim();
const watch = typeof cfg.watch === 'string' ? JSON.parse(cfg.watch) : cfg.watch;
const MONTHS = Number(cfg.months) || 24;
if (!key || !token || !Array.isArray(watch) || !watch.length) throw new Error('「설정」 노드의 serviceKey · githubToken · watch 를 확인하세요');

const BASE = 'https://apis.data.go.kr/1613000';
const EP = { trade: 'RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev', rent: 'RTMSDataSvcAptRent/getRTMSDataSvcAptRent' };
const tag = (x, k) => { const m = x.match(new RegExp(`<${k}>\\s*([\\s\\S]*?)\\s*</${k}>`)); return m ? m[1].trim() : ''; };
const num = (s) => Number(String(s || '').replace(/[,\s]/g, '')) || 0;
function parseItems(xml, kind) {
  const code = tag(xml, 'resultCode');
  if (code && !['00', '000'].includes(code)) throw new Error(`국토부 API 오류 ${code}: ${tag(xml, 'resultMsg')}`);
  if (!code && /<returnAuthMsg>/.test(xml)) throw new Error(`국토부 API 인증 오류: ${tag(xml, 'returnAuthMsg')}`);
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const b = m[1];
    const o = { date: `${tag(b, 'dealYear')}-${String(tag(b, 'dealMonth')).padStart(2, '0')}-${String(tag(b, 'dealDay')).padStart(2, '0')}`, apt: tag(b, 'aptNm'), area: Number(tag(b, 'excluUseAr')) || 0, floor: num(tag(b, 'floor')), dong: tag(b, 'umdNm') };
    if (kind === 'trade') { o.price = num(tag(b, 'dealAmount')) * 10000; o.canceled = tag(b, 'cdealType') === 'O'; }
    else { o.deposit = num(tag(b, 'deposit')) * 10000; o.rent = num(tag(b, 'monthlyRent')) * 10000; }
    return o;
  }).filter((r) => /^\d{4}-\d\d-\d\d$/.test(r.date));
}
const norm = (s) => String(s).replace(/\s/g, '');
const matches = (r, w) => norm(r.apt).includes(norm(w.apt)) && Math.abs(r.area - w.area) <= (w.tol ?? 1);
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : Math.round((s[h - 1] + s[h]) / 2); };
const now = new Date(Date.now() + 9 * 3600e3);
const ym = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const months = Array.from({ length: MONTHS }, (_, i) => ym(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))));

const cache = new Map(), seen = {};
const get = async (kind, lawd, m) => {
  const k = `${kind}|${lawd}|${m}`;
  if (!cache.has(k)) {
    const xml = await this.helpers.httpRequest({ method: 'GET', url: `${BASE}/${EP[kind]}`, qs: { serviceKey: key, LAWD_CD: lawd, DEAL_YMD: m, pageNo: 1, numOfRows: 1000 }, json: false });
    const rows = parseItems(String(xml), kind);
    cache.set(k, rows);
    for (const r of rows) (seen[lawd] ||= new Set()).add(r.apt);
  }
  return cache.get(k);
};

const items = {};
for (const w of watch) {
  try {
    const got = { trade: [], rent: [] };
    for (const kind of ['trade', 'rent']) for (const m of months) got[kind].push(...(await get(kind, w.lawd, m)).filter((r) => matches(r, w)));
    const t = got.trade.filter((x) => !x.canceled).sort((a, b) => b.date.localeCompare(a.date));
    const r = got.rent.sort((a, b) => b.date.localeCompare(a.date));
    const jeonse = r.filter((x) => !x.rent);
    const recent = t.slice(0, 5).map((x) => x.price);
    // 월별 요약: 앱의 추이 그래프용(앞으로 쓸 자리)
    const byM = {};
    for (const x of t) (byM[x.date.slice(0, 7)] ||= { trade: [], jeonse: [] }).trade.push(x.price);
    for (const x of jeonse) (byM[x.date.slice(0, 7)] ||= { trade: [], jeonse: [] }).jeonse.push(x.deposit);
    items[w.id] = {
      apt: w.apt, area: w.area, lawd: w.lawd,
      trades: t.slice(0, 20), rents: r.slice(0, 20),
      lastTrade: t[0] || null, avg5: recent.length ? Math.round(recent.reduce((s, v) => s + v, 0) / recent.length) : 0, median5: median(recent),
      lastJeonse: jeonse[0] || null, jeonseMedian5: median(jeonse.slice(0, 5).map((x) => x.deposit)),
      jeonseRatio: median(recent) && median(jeonse.slice(0, 5).map((x) => x.deposit)) ? Math.round(median(jeonse.slice(0, 5).map((x) => x.deposit)) / median(recent) * 1000) / 10 : null,
      monthly: Object.keys(byM).sort().map((k) => ({ ym: k, tradeCount: byM[k].trade.length, tradeMedian: median(byM[k].trade), jeonseCount: byM[k].jeonse.length, jeonseMedian: median(byM[k].jeonse) })),
      updated: now.toISOString().slice(0, 10), error: '',
    };
  } catch (e) { items[w.id] = { apt: w.apt, area: w.area, lawd: w.lawd, updated: now.toISOString().slice(0, 10), error: String(e.message || e) }; }
}
const out = { schema: 2, source: 'n8n', updated: now.toISOString(), months: MONTHS, items };
const content = JSON.stringify(out, null, 1);

// GitHub: 기존 파일의 sha를 받아 그 위에 새 내용을 올린다
const gh = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'n8n-estate', 'X-GitHub-Api-Version': '2022-11-28' };
const url = `https://api.github.com/repos/${repo}/contents/data/estate.json`;
let sha;
try { sha = (await this.helpers.httpRequest({ method: 'GET', url, headers: gh, json: true })).sha; } catch (e) { /* 처음이면 파일이 없음 */ }
await this.helpers.httpRequest({ method: 'PUT', url, headers: gh, json: true, body: { message: `chore: 실거래가 갱신 (n8n ${now.toISOString().slice(0, 10)})`, content: Buffer.from(content, 'utf8').toString('base64'), sha, branch: 'main' } });

// 실행 결과 화면에 보이는 요약 (단지 이름 확인용: seen = 그 시군구에서 실제로 나온 단지명들)
return Object.entries(items).map(([id, it]) => ({ json: {
  id, 단지: it.apt, 면적: it.area, 오류: it.error || '없음',
  최근매매: it.lastTrade ? `${it.lastTrade.date} ${Math.round(it.lastTrade.price / 1e6) / 100}억` : '없음',
  최근전세: it.lastJeonse ? `${it.lastJeonse.date} ${Math.round(it.lastJeonse.deposit / 1e6) / 100}억` : '없음',
  매매건수: (it.trades || []).length, 전월세건수: (it.rents || []).length,
  이_지역_단지명_예시: [...(seen[it.lawd] || [])].filter((n) => !it.error).slice(0, 30).join(', '),
} }));
