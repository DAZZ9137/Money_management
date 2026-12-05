// 월말 종가 모음: 국내 전 종목(주식·ETF) + 미국 주요 종목·ETF → data/prices_monthly.json
// 보유 종목만 골라 받지 않고 넓은 범위를 통째로 받는다: 공개 저장소에 '무엇을 들고 있는지'가 드러나지 않게 하기 위함.
// 값: 각 달의 마지막 거래일 종가(국내 원, 미국 달러). 환율은 data/market.json 의 KRW=X 월말 값을 함께 넣는다.
import { readFile, writeFile } from 'node:fs/promises';

const OUT = process.argv[2] || 'data/prices_monthly.json';
const FROM = '2025-01';
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; jasan-app/1.0)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, type = 'json', tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return type === 'json' ? await res.json() : await res.text();
    } catch (e) { if (i === tries - 1) { console.warn('실패', url, e.message); return null; } await sleep(800 * (i + 1)); }
  }
}
async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}
const months = (() => { const a = []; const now = new Date(); let y = 2025, m = 1; while (y < now.getUTCFullYear() || (y === now.getUTCFullYear() && m <= now.getUTCMonth() + 1)) { a.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } } return a; })();
const toRow = (byMonth) => months.map((ym) => (byMonth[ym] != null ? byMonth[ym] : null));

// ── 국내 종목 목록 ──
let krEtf = [];
const krMkt = {}; // 종목코드 → KOSPI·KOSDAQ (ETF는 유가증권시장 상장이라 KOSPI)
async function krList() {
  const codes = new Map();
  for (const mk of ['KOSPI', 'KOSDAQ']) {
    for (let p = 1; p < 60; p++) {
      const j = await get(`https://m.stock.naver.com/api/stocks/marketValue/${mk}?page=${p}&pageSize=100`);
      const list = j?.stocks || [];
      for (const s of list) if (s.itemCode) { codes.set(s.itemCode, s.stockName || ''); krMkt[s.itemCode] = mk; }
      if (list.length < 100) break;
    }
  }
  const n1 = codes.size; const before = new Set(codes.keys());
  const etf = await get('https://finance.naver.com/api/sise/etfItemList.nhn');
  for (const e of etf?.result?.etfItemList || []) if (e.itemcode) codes.set(e.itemcode, e.itemname || '');
  if (codes.size === n1) { // 대체 경로
    for (let p = 1; p < 20; p++) {
      const j = await get(`https://m.stock.naver.com/api/stocks/etf?page=${p}&pageSize=100`);
      const list = j?.stocks || j?.etfs || [];
      for (const s of list) if (s.itemCode) codes.set(s.itemCode, s.stockName || '');
      if (list.length < 100) break;
    }
  }
  console.log('국내 목록', n1, '주식 +', codes.size - n1, 'ETF');
  krEtf = [...codes.keys()].filter((c) => !before.has(c));
  return codes;
}
// 네이버 월봉: data="YYYYMMDD|시|고|저|종|량"
async function krMonthly(code) {
  const x = await get(`https://fchart.stock.naver.com/sise.nhn?symbol=${code}&timeframe=month&count=30&requestType=0`, 'text');
  const by = {};
  for (const m of (x || '').matchAll(/data="(\d{8})\|[^|]*\|[^|]*\|[^|]*\|([\d.]+)\|/g)) by[`${m[1].slice(0, 4)}-${m[1].slice(4, 6)}`] = Number(m[2]);
  return by;
}
// ── 미국: S&P500·나스닥100 구성 종목 + 주요 ETF ──
const US_ETF = `SPY VOO IVV VTI QQQ QQQM DIA IWM VT VEA VWO EFA EEM VXUS SCHB SCHX SCHG SCHD VUG VTV VYM VIG DGRO DGRW DGRS NOBL SDY HDV JEPI JEPQ SPYD SPHD DIVO QYLD XYLD RYLD SCHY
TQQQ SQQQ QLD QID SSO SDS UPRO SPXU SPXL SPXS TNA TZA SOXL SOXS TECL TECS FNGU FNGD LABU LABD TMF TMV UDOW SDOW USD SMH SOXX XSD
TSLL TSLQ NVDL NVDU NVDD METU METD AMZU AMZD GGLL GGLS MSFU MSFD AAPU AAPD CONL MSTU MSTX MSTZ PLTU AMDL TSMX BITX ETHU SOXQ
SGOV BIL SHV SHY IEI IEF TLT TLH GOVT VGSH VGIT VGLT BND AGG LQD HYG JNK TIP SCHP BOXX USFR TFLO TLTW MUB VCIT VCSH EMB
XLK XLF XLE XLV XLY XLP XLI XLU XLB XLRE XLC VGT VHT VFH VDE VNQ IGV SKYY CIBR HACK BOTZ ROBO ARKK ARKW ARKG ARKQ ARKF ITA XAR UFO
GLD IAU GLDM SLV PPLT USO UNG DBC PDBC CPER URA URNM LIT REMX COPX GDX GDXJ SIL
IBIT FBTC GBTC ETHA ETHE BITO BITB ARKB
EWJ EWY EWT EWZ EWG EWU EWC EWA MCHI FXI KWEB INDA INDY VNM EWW ASHR
IJH IJR MDY VO VB VBR VBK IWF IWD IWB RSP SPLG SPMD SPSM QUAL MTUM USMV VLUE SIZE COWZ CALF AVUV
SPCX ARM RDDT CRWV CRCL CART RBLX COIN HOOD SOFI PLTR SNOW U NET DDOG CRWD ZS MDB TTD SHOP SE MELI NU UBER LYFT ABNB DASH RIVN LCID IONQ RGTI QBTS SOUN SMCI MSTR`.split(/\s+/).filter(Boolean);
const NDX = `AAPL MSFT NVDA AMZN META GOOGL GOOG AVGO TSLA COST NFLX AMD PEP ADBE CSCO TMUS QCOM INTU TXN AMGN ISRG CMCSA HON AMAT BKNG VRTX ADP PANW GILD SBUX MU ADI LRCX MELI INTC REGN KLAC MDLZ SNPS CDNS PYPL CTAS MAR CRWD ORLY ASML MRVL CSX PDD ABNB FTNT ROP WDAY CEG ADSK NXPI PCAR CHTR MNST TTD AEP CPRT FANG PAYX ROST KDP ODFL FAST EA BKR DDOG VRSK KHC CTSH EXC GEHC XEL LULU AZN CCEP IDXX CSGP TTWO ZS DXCM ANSS ON CDW BIIB GFS MDB WBD ARM APP PLTR AXON MSTR SHOP TEAM DASH LIN`;
async function usList() {
  const set = new Set([...US_ETF, ...NDX.split(/\s+/)]);
  const csv = await get('https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv', 'text');
  let n = 0;
  for (const line of (csv || '').split('\n').slice(1)) { const t = line.split(',')[0]?.trim(); if (/^[A-Z.]{1,6}$/.test(t)) { set.add(t.replace('.', '-')); n++; } }
  console.log('미국 목록: S&P500', n, '/ 전체', set.size);
  if (n < 400) throw new Error('S&P500 목록을 받지 못했습니다.');
  return [...set];
}
const usEx = {}; // 미국 종목 → NASDAQ·NYSE(뉴욕증권거래소·NYSE Arca 포함)
async function usMonthly(sym) {
  for (const host of ['query1', 'query2']) {
    const j = await get(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=3y&interval=1d`, 'json', 2);
    const r = j?.chart?.result?.[0];
    if (!r?.timestamp) continue;
    const by = {}, c = r.indicators?.quote?.[0]?.close || [];
    const ex = r.meta?.exchangeName || r.meta?.fullExchangeName || '';
    usEx[sym] = /^(NMS|NGM|NCM|NAS)/i.test(ex) || /nasdaq/i.test(ex) ? 'NASDAQ' : ex ? 'NYSE' : undefined;
    r.timestamp.forEach((t, i) => { if (c[i] != null) by[new Date(t * 1000).toISOString().slice(0, 7)] = Math.round(c[i] * 10000) / 10000; }); // 같은 달의 마지막 거래일 값이 남는다
    return by;
  }
  return {};
}

async function main() {
  const kr = await krList();
  const krCodes = [...kr.keys()];
  const krRows = await pool(krCodes, 8, async (c) => toRow(await krMonthly(c)));
  const us = await usList();
  const usRows = await pool(us, 6, async (s) => toRow(await usMonthly(s)));
  let fx = {};
  try { const m = JSON.parse(await readFile('data/market.json', 'utf8')); for (const [d, v] of m.items['KRW=X'].series) fx[d.slice(0, 7)] = Math.round(v * 100) / 100; } catch { /* 없음 */ }
  const out = { updated: new Date().toISOString(), note: '각 달 마지막 거래일 종가. 국내 원, 미국 달러. 진행 중인 달은 마지막 수집일 값', months,
    fx: toRow(fx), kr: {}, krName: {}, us: {}, krEtf: [], usEtf: [] };
  krCodes.forEach((c, i) => { if (krRows[i].some((v) => v != null)) { out.kr[c] = krRows[i]; out.krName[c] = kr.get(c); } });
  us.forEach((s, i) => { if (usRows[i].some((v) => v != null)) out.us[s] = usRows[i]; });
  out.krEtf = krEtf.filter((c) => out.kr[c]);
  out.krMkt = {}; for (const c of Object.keys(out.kr)) out.krMkt[c] = krMkt[c] || 'KOSPI';
  out.usEx = {}; for (const s of Object.keys(out.us)) if (usEx[s]) out.usEx[s] = usEx[s];
  out.usEtf = US_ETF.filter((x) => out.us[x] && !/^(SPCX|ARM|RDDT|CRWV|CRCL|CART|RBLX|COIN|HOOD|SOFI|PLTR|SNOW|U|NET|DDOG|CRWD|ZS|MDB|TTD|SHOP|SE|MELI|NU|UBER|LYFT|ABNB|DASH|RIVN|LCID|IONQ|RGTI|QBTS|SOUN|SMCI|MSTR)$/.test(x));
  console.log('저장: 국내', Object.keys(out.kr).length, '미국', Object.keys(out.us).length, '개월', months.length);
  if (Object.keys(out.us).length < 600) throw new Error('미국 시세가 너무 적게 모였습니다.');
  if (Object.keys(out.kr).length < 500) throw new Error('국내 시세가 너무 적게 모였습니다(접속 차단 의심). 저장하지 않습니다.');
  await writeFile(OUT, JSON.stringify(out));
}
main().catch((e) => { console.error(e); process.exit(1); });
