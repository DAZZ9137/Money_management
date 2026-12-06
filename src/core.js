// 셀프자산관리 core — 엑셀 파싱·거래 정규화·집계. 브라우저와 Node(검증용) 공용, 외부 라이브러리 없음.

// ───────── ZIP(xlsx) 읽기 ─────────
async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** ZIP 표준 암호(ZipCrypto) 해제. 비밀번호가 틀리면 null. */
function zipDecrypt(data, password, check) {
  let k0 = 0x12345678, k1 = 0x23456789, k2 = 0x34567890;
  const crcByte = (c, b) => (CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)) >>> 0;
  const upd = (b) => {
    k0 = crcByte(k0, b);
    k1 = (Math.imul((k1 + (k0 & 0xff)) >>> 0, 134775813) + 1) >>> 0;
    k2 = crcByte(k2, k1 >>> 24);
  };
  for (const b of new TextEncoder().encode(password)) upd(b);
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const t = (k2 | 2) & 0xffff;
    const c = data[i] ^ ((Math.imul(t, t ^ 1) >>> 8) & 0xff);
    out[i] = c; upd(c);
  }
  if (out[11] !== check) return null;
  return out.subarray(12);
}

/** ZIP 읽기. password: 암호 걸린 ZIP(뱅크샐러드 내보내기)일 때. */
export async function unzip(buffer, password = null) {
  const u8 = new Uint8Array(buffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('엑셀(xlsx)·ZIP 파일 형식이 아닙니다.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  const dec = new TextDecoder('utf-8');
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('파일이 손상되었습니다.');
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const mtime = dv.getUint16(p + 12, true), mdate = dv.getUint16(p + 14, true);
    const crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    const lnlen = dv.getUint16(local + 26, true), lelen = dv.getUint16(local + 28, true);
    const start = local + 30 + lnlen + lelen;
    let modified = `${(mdate >> 9) + 1980}-${String((mdate >> 5) & 15).padStart(2, '0')}-${String(mdate & 31).padStart(2, '0')}T${String(mtime >> 11).padStart(2, '0')}:${String((mtime >> 5) & 63).padStart(2, '0')}:00`;
    // 확장 시간 필드(UT, UTC 초)가 있으면 한국 시각으로 바꿔 쓴다
    for (let e = p + 46 + nlen; e + 4 <= p + 46 + nlen + elen;) {
      const tag = dv.getUint16(e, true), sz = dv.getUint16(e + 2, true);
      if (tag === 0x5455 && sz >= 5 && (u8[e + 4] & 1)) {
        const d = new Date(dv.getUint32(e + 5, true) * 1000 + 9 * 3600e3);
        modified = d.toISOString().slice(0, 19);
      }
      e += 4 + sz;
    }
    files[name] = { method, data: u8.subarray(start, start + csize), encrypted: !!(flags & 1), check: flags & 8 ? (mtime >> 8) & 0xff : crc >>> 24, crc, modified };
    p += 46 + nlen + elen + clen;
  }
  async function bytes(name) {
    const f = files[name];
    if (!f) return null;
    let data = f.data;
    if (f.encrypted) {
      if (method99(f)) throw new Error('지원하지 않는 암호 방식(AES)입니다.');
      if (password == null) { const e = new Error('비밀번호가 필요한 파일입니다.'); e.code = 'password'; throw e; }
      data = zipDecrypt(data, password, f.check);
      if (!data) { const e = new Error('비밀번호가 맞지 않습니다.'); e.code = 'password'; throw e; }
    }
    const raw = f.method === 0 ? data : f.method === 8 ? await inflateRaw(data) : null;
    if (!raw) throw new Error('지원하지 않는 압축 방식입니다.');
    if (f.encrypted && crc32(raw) !== f.crc) { const e = new Error('비밀번호가 맞지 않습니다.'); e.code = 'password'; throw e; }
    return raw;
  }
  const method99 = (f) => f.method === 99;
  return {
    names: () => Object.keys(files),
    info: (name) => files[name],
    encrypted: () => Object.values(files).some((f) => f.encrypted),
    has: (name) => name in files,
    bytes,
    async text(name) { const b = await bytes(name); return b == null ? null : dec.decode(b); },
  };
}

// ───────── XML 도우미 (정규식 기반, 단순 xlsx 전용) ─────────
const decodeXml = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = decodeXml(m[2]);
  return out;
}
const textRuns = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
  .map((m) => decodeXml(m[1])).join('');

function colIndex(ref) {
  const m = /^[A-Z]+/.exec(ref || 'A');
  let n = 0;
  for (const ch of m[0]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** sheetRef: 시트 순번(0부터) 또는 시트 이름. 반환값에 전체 시트 이름 목록(sheetNames)도 담는다. */
export async function readXlsxRows(buffer, sheetRef = 0) {
  const zip = await unzip(buffer);
  const sst = [];
  const sstXml = await zip.text('xl/sharedStrings.xml');
  if (sstXml) for (const m of sstXml.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) sst.push(m[1] ? textRuns(m[1]) : '');
  const wb = await zip.text('xl/workbook.xml');
  const rels = await zip.text('xl/_rels/workbook.xml.rels');
  const relMap = {};
  for (const m of (rels || '').matchAll(/<Relationship\b[^>]*>/g)) { const a = attrs(m[0]); relMap[a.Id] = a.Target; }
  const sheets = [...(wb || '').matchAll(/<sheet\b[^>]*>/g)].map((m) => {
    const a = attrs(m[0]);
    const target = relMap[a['r:id']] || '';
    return { name: a.name, path: target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.?\//, '') };
  });
  if (!sheets.length) return { sheetName: '', sheetNames: [], rows: [] };
  const byName = typeof sheetRef === 'string' ? sheets.find((s) => s.name === sheetRef) : null;
  const sheet = byName || sheets[Math.min(typeof sheetRef === 'number' ? sheetRef : 0, sheets.length - 1)];
  const xml = await zip.text(sheet.path);
  const rows = [];
  for (const rm of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells = [];
    for (const cm of (rm[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = attrs(cm[1]);
      const body = cm[2] || '';
      const idx = colIndex(a.r);
      let value = null;
      if (a.t === 'inlineStr') value = textRuns(body);
      else {
        const v = /<v>([\s\S]*?)<\/v>/.exec(body);
        if (v) {
          const raw = decodeXml(v[1]);
          if (a.t === 's') value = sst[+raw] ?? raw;
          else if (a.t === 'b') value = raw === '1';
          else if (a.t === 'str' || a.t === 'e') value = raw;
          else value = raw.trim() !== '' && !isNaN(+raw) ? +raw : raw;
        }
      }
      cells[idx] = value;
    }
    rows.push(Array.from(cells, (v) => (v === undefined ? null : v)));
  }
  return { sheetName: sheet.name, sheetNames: sheets.map((s) => s.name), rows };
}

// ───────── 거래 정규화 ─────────
const pad = (n) => String(n).padStart(2, '0');
function isoFromUtcMs(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}
export function excelSerialToIso(v) {
  const serial = typeof v === 'number' ? v : NaN;
  if (!(serial > 0 && serial < 80000)) return null;
  return isoFromUtcMs(Math.round((serial - 25569) * 86400000));
}
function parseDateValue(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return excelSerialToIso(v);
  const m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(String(v).trim());
  if (!m) return null;
  return `${m[1]}-${pad(m[2])}-${pad(m[3])}T${pad(m[4] || 0)}:${pad(m[5] || 0)}:${pad(m[6] || 0)}`;
}
const clean = (v) => (v == null ? '' : String(v).trim());
function amountOf(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  const n = Number(String(v).replace(/[,원\s]/g, ''));
  return isNaN(n) ? 0 : n;
}

// 53비트 FNV-1a 계열 해시 → 거래 id
export function hashId(str) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  return ((h2 >>> 0) * 0x200000 + ((h1 >>> 0) & 0x1fffff)).toString(36);
}

export const TX_TYPES = { INCOME: '수입', EXPENSE: '지출' };
export const isTransfer = (t) => String(t).includes('이체');

/** 편한가계부 내보내기 행 → 거래 목록. 헤더(날짜, 수입/지출)를 찾아 열 이름으로 읽는다. */
export function parseTransactions(rows, fileName = '') {
  const hi = rows.findIndex((r) => r && r.some((x) => clean(x) === '날짜') && r.some((x) => clean(x) === '수입/지출'));
  if (hi < 0) return { ok: false, error: '편한가계부 내보내기 양식(날짜, 수입/지출 열)을 찾지 못했습니다.', transactions: [] };
  const header = rows[hi].map(clean);
  const col = (name) => header.indexOf(name);
  const C = { date: col('날짜'), asset: col('자산'), cat: col('분류'), sub: col('소분류'), desc: col('내용'),
    won: col('금액(원)'), amt: col('금액'), type: col('수입/지출'), memo: col('메모') };
  const get = (r, i) => (i >= 0 ? r[i] : null);
  const out = [];
  let skipped = 0;
  for (const r of rows.slice(hi + 1)) {
    if (!r || !r.length) continue;
    const date = parseDateValue(get(r, C.date));
    const type = clean(get(r, C.type));
    const amount = Math.abs(amountOf(get(r, C.won)) || amountOf(get(r, C.amt)));
    if (!date || !type || !amount) { skipped++; continue; }
    const tx = {
      date, month: date.slice(0, 7), type,
      asset: clean(get(r, C.asset)),
      category: clean(get(r, C.cat)) || '미분류',
      subcategory: clean(get(r, C.sub)) || '미분류',
      description: clean(get(r, C.desc)),
      memo: clean(get(r, C.memo)),
      amount, source: fileName,
    };
    tx.id = hashId([tx.date, tx.asset, tx.category, tx.subcategory, tx.description, tx.amount, tx.type].join('␟'));
    out.push(tx);
  }
  return { ok: true, transactions: out, skipped };
}

/** 같은 내용의 거래는 하나만 남긴다. */
export function dedup(txs) {
  const seen = new Set();
  const out = [];
  let removed = 0;
  for (const t of txs) { if (seen.has(t.id)) { removed++; continue; } seen.add(t.id); out.push(t); }
  return { transactions: out, removed };
}

/**
 * 불러오기 계획: 파일별 거래를 월 단위로 묶어, 같은 월이 여러 파일에 있으면 마지막 파일(수정 시각 기준)을 쓴다.
 * 기존 저장 데이터의 해당 월은 통째로 교체한다.
 */
export function planImport(existing, parsedFiles) {
  const byMonth = new Map(); // month -> {file, txs}
  const conflicts = [];
  const files = [...parsedFiles].sort((a, b) => (a.lastModified || 0) - (b.lastModified || 0));
  for (const f of files) {
    const months = new Map();
    for (const t of f.transactions) { if (!months.has(t.month)) months.set(t.month, []); months.get(t.month).push(t); }
    for (const [m, txs] of months) {
      if (byMonth.has(m)) conflicts.push({ month: m, dropped: byMonth.get(m).file, used: f.name });
      byMonth.set(m, { file: f.name, txs });
    }
  }
  const months = [...byMonth.keys()].sort();
  const monthSet = new Set(months);
  const kept = existing.filter((t) => !monthSet.has(t.month));
  const incoming = dedup([...byMonth.values()].flatMap((v) => v.txs));
  const replacedMonths = months.filter((m) => existing.some((t) => t.month === m));
  const merged = [...kept, ...incoming.transactions].sort((a, b) => a.date.localeCompare(b.date));
  return { months, replacedMonths, newMonths: months.filter((m) => !replacedMonths.includes(m)),
    conflicts, duplicatesRemoved: incoming.removed, incomingCount: incoming.transactions.length, merged };
}

// ───────── 집계 ─────────
/**
 * flags: { [txId]: { nonIncome: true, oneOff: true } }
 *  - nonIncome: 소득이 아닌 입금(보증금 반환 등) — 수입 계산에서만 뺀다
 *  - oneOff: 일회성 거래(보증금 인상분·큰 목돈 등) — 수입·지출·저축 계산과 그래프에서 뺀다(CASH_OPTS.includeOneOff가 켜지면 포함)
 */
export const CASH_OPTS = { includeOneOff: false };
export const isOneOff = (t, flags) => !!flags?.[t.id]?.oneOff && (t.type === TX_TYPES.INCOME || t.type === TX_TYPES.EXPENSE);
/** 현금흐름·소비 분석에 쓸 거래(일회성으로 표시한 거래는 기본적으로 뺀다) */
export const cashTxs = (txs, flags = {}) => (CASH_OPTS.includeOneOff ? txs : txs.filter((t) => !isOneOff(t, flags)));
export function monthlyCashflow(txs, flags = {}) {
  const g = new Map();
  for (const t of txs) {
    if (!g.has(t.month)) g.set(t.month, { month: t.month, income: 0, expense: 0, transfer: 0, nonIncome: 0, oneOffIn: 0, oneOffOut: 0 });
    const r = g.get(t.month);
    if (!CASH_OPTS.includeOneOff && isOneOff(t, flags)) { r[t.type === TX_TYPES.INCOME ? 'oneOffIn' : 'oneOffOut'] += t.amount; continue; }
    if (t.type === TX_TYPES.INCOME) { if (flags[t.id]?.nonIncome) r.nonIncome += t.amount; else r.income += t.amount; }
    else if (t.type === TX_TYPES.EXPENSE) r.expense += t.amount;
    else if (isTransfer(t.type)) r.transfer += t.amount;
  }
  return [...g.values()].sort((a, b) => a.month.localeCompare(b.month)).map((r) => ({
    ...r, saving: r.income - r.expense, savingRate: r.income ? ((r.income - r.expense) / r.income) * 100 : 0,
  }));
}

function groupSum(list, key) {
  const m = new Map();
  for (const t of list) m.set(key(t), (m.get(key(t)) || 0) + t.amount);
  return [...m.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
}
const inMonth = (month) => (month instanceof Set ? (t) => month.has(t.month) : (t) => !month || t.month === month);

export const spendingByCategory = (txs, month) => groupSum(txs.filter((t) => t.type === TX_TYPES.EXPENSE && inMonth(month)(t)), (t) => t.category);
export const spendingBySub = (txs, month, cat) => groupSum(txs.filter((t) => t.type === TX_TYPES.EXPENSE && inMonth(month)(t) && t.category === cat), (t) => t.subcategory);
export function topMerchants(txs, month, cat, limit = 10) {
  const list = txs.filter((t) => t.type === TX_TYPES.EXPENSE && inMonth(month)(t) && (!cat || t.category === cat));
  const m = new Map();
  for (const t of list) {
    const k = t.description || '(내용 없음)';
    const r = m.get(k) || { name: k, amount: 0, count: 0 };
    r.amount += t.amount; r.count++;
    m.set(k, r);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount).slice(0, limit);
}
export function categoryTrend(txs, cat, months) {
  return months.map((m) => ({ month: m, amount: txs.filter((t) => t.type === TX_TYPES.EXPENSE && t.month === m && t.category === cat).reduce((s, t) => s + t.amount, 0) }));
}
export const incomeByCategory = (txs, month, flags = {}) => groupSum(txs.filter((t) => t.type === TX_TYPES.INCOME && inMonth(month)(t) && !flags[t.id]?.nonIncome), (t) => t.category);

/** 데이터 점검: 미분류 지출, 월별 건수, 계좌 목록 */
export function dataCheck(txs) {
  const months = [...new Set(txs.map((t) => t.month))].sort();
  const unclassified = txs.filter((t) => t.type === TX_TYPES.EXPENSE && (t.category === '미분류' || t.category === '기타' && t.subcategory === '미분류'));
  const accounts = groupSum(txs, (t) => t.asset).map((a) => ({ name: a.name, count: txs.filter((t) => t.asset === a.name).length }));
  const gaps = [];
  for (let i = 1; i < months.length; i++) {
    const [y, m] = months[i - 1].split('-').map(Number);
    const next = m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
    if (next !== months[i]) gaps.push(`${months[i - 1]} → ${months[i]}`);
  }
  return { months, unclassified, accounts, gaps };
}

// ───────── 저축 구성·투자 이체 (기존 대시보드 v1.3.0 규칙 이식) ─────────
const squash = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
export const DEFAULT_SETTINGS = {
  // 이체 목적지(분류·소분류)에 이 문구가 있으면 저축·투자 납입으로 본다
  savingsKeywords: ['증권)', '미래에셋)', 'sema)', '적금', 'bs)', 'ub)'],
  // 계좌·분류·내용에 이 문구가 있으면 투자 이체로 본다 (BS), UB) 약어는 가상자산)
  investKeywords: ['미래에셋', '메리츠', '연금', 'isa', '주식', '빗썸', '업비트', '증권'],
};
export function isSavingsTransfer(t, keywords) {
  if (!isTransfer(t.type)) return false;
  const dest = squash(`${t.category} ${t.subcategory}`);
  return keywords.some((k) => k && dest.includes(squash(k)));
}
export function savingsByMonth(txs, keywords) {
  const m = {};
  for (const t of txs) if (isSavingsTransfer(t, keywords)) m[t.month] = (m[t.month] || 0) + t.amount;
  return m;
}
const COIN_ALIAS = /(^|[^a-z0-9])(bs|ub)\s*\)/i;
export function investmentTransfers(txs, month, keywords) {
  return txs.filter((t) => (!month || t.month === month) && isTransfer(t.type) && (() => {
    const h = `${t.asset} ${t.category} ${t.subcategory} ${t.description}`.toLowerCase();
    return keywords.some((k) => k && h.includes(k.toLowerCase())) || COIN_ALIAS.test(h);
  })());
}
export const incomeBySub = (txs, month, cat, flags = {}) => groupSum(txs.filter((t) => t.type === TX_TYPES.INCOME && inMonth(month)(t) && t.category === cat && !flags[t.id]?.nonIncome), (t) => t.subcategory);

// ───────── 자산현황(평가액) 시트 ─────────
function cellDate(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) return excelSerialToIso(v).slice(0, 10);
  const s = clean(v);
  let m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = /^(\d{4})[-./년\s]+(\d{1,2})월?$/.exec(s);
  if (m) { const y = +m[1], mo = +m[2]; const last = new Date(Date.UTC(y, mo, 0)).getUTCDate(); return `${y}-${pad(mo)}-${pad(last)}`; }
  return null;
}
/**
 * 가로형 자산현황 시트: A=구분, B=계좌, C=기준원금(선택), 그 오른쪽=평가일 열.
 * '*'로 시작하는 행 아래는 상위 계좌의 세부 내역으로 보고 합계에서 빼도록 detail 표시를 한다.
 */
export function parseValuationSheet(rows) {
  let hi = -1, best = 0;
  rows.slice(0, 8).forEach((r, i) => { const n = (r || []).slice(2).filter((v) => cellDate(v)).length; if (n > best) { best = n; hi = i; } });
  if (hi < 0) return { ok: false, error: '평가일(날짜) 열을 찾지 못했습니다. A=구분, B=계좌, C=기준원금, D열부터 날짜 형식인지 확인하세요.', records: [] };
  const header = rows[hi];
  const label = (col) => rows.slice(0, hi + 1).map((r) => clean((r || [])[col])).join('').replace(/\s/g, '');
  const hasBaseline = label(2).includes('기준원금');
  const separateDate = label(3).includes('원금기준일');
  const start = separateDate ? 4 : hasBaseline ? 3 : 2;
  const dateCols = header.map((v, i) => ({ i, date: i >= start ? cellDate(v) : null })).filter((c) => c.date);
  const records = [];
  let category = '', detail = false;
  for (const r of rows.slice(hi + 1)) {
    if (!r) continue;
    const a = clean(r[0]), b = clean(r[1]).replace(/\s+/g, ' ');
    if (a.startsWith('*')) { detail = true; category = ''; continue; }
    if (a) category = a;
    if (!b) continue;
    const baseline = hasBaseline && clean(r[2]) !== '' ? amountOf(r[2]) : null;
    const baselineDate = separateDate ? cellDate(r[3]) : hasBaseline && dateCols.length ? dateCols[0].date : null;
    for (const c of dateCols) {
      if (r[c.i] == null || clean(r[c.i]) === '') continue;
      records.push({ date: c.date, month: c.date.slice(0, 7), category: category || '미분류', account: b,
        amount: amountOf(r[c.i]), baseline, baselineDate, detail, parent: detail ? category : '' });
    }
  }
  return { ok: records.length > 0, error: records.length ? '' : '읽을 행이 없습니다.', records, dates: dateCols.map((c) => c.date) };
}

export const isDebtRecord = (r) => /전세금|보증금/.test(r.category + r.account) || r.category.includes('대출');
/** 부동산·주식·가상자산 중 하나, 비교 대상이 아니면 null (기존 대시보드 규칙) */
export function assetGroup(r) {
  const cat = r.category.trim().toLowerCase(), acc = r.account.trim().toLowerCase(), both = `${cat} ${acc}`;
  if (/전세금|보증금|대출|증여/.test(both)) return null;
  if (cat.includes('부동산')) return '부동산';
  if (/가상자산|암호화폐|코인|빗썸|업비트|bitcoin|crypto/.test(both) || /^(bs|ub)(\)|$)/.test(acc)) return '가상자산';
  if (['저축', '적금', '예금', '자유입출금'].includes(cat)) return null;
  if (['투자', '주식', '증권'].includes(cat) || /미래에셋|메리츠|isa|주식|증권|etf/.test(acc)) return '주식';
  return null;
}
export const ASSET_GROUPS = ['부동산', '주식', '가상자산'];

/** 평가일별 자산군 합계. 세부 내역 행은 상위 계좌에 이미 포함되어 있어 더하지 않는다. */
export function valuationSummary(vals) {
  const dates = [...new Set(vals.map((v) => v.date))].sort();
  return dates.map((date) => {
    const rows = vals.filter((v) => v.date === date);
    const g = { 부동산: 0, 주식: 0, 가상자산: 0 }, excluded = [], details = [];
    let debt = 0;
    for (const r of rows) {
      if (r.detail) { details.push(r); continue; }
      if (isDebtRecord(r)) { debt += r.amount; continue; }
      const k = assetGroup(r);
      if (k) g[k] += r.amount; else excluded.push(r);
    }
    return { date, groups: g, total: ASSET_GROUPS.reduce((s, k) => s + g[k], 0), debt, excluded, details, rows };
  });
}

// ───────── 투자 원금·수익률 (portfolio_core 이식) ─────────
const PERF_EXCLUDED = ['자유입출금', '대출', '증여', '전세금', '보증금'];
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
function resolveAccount(label, names) {
  const n = norm(label);
  if (!n) return null;
  let m = names.filter((a) => norm(a) === n);
  if (m.length === 1) return m[0];
  m = names.filter((a) => n.includes(norm(a)) || norm(a).includes(n));
  return m.length === 1 ? m[0] : null;
}
function investFlows(txs, names) {
  const flows = {}, ambiguous = [];
  for (const t of txs) {
    if (!isTransfer(t.type)) continue;
    const src = resolveAccount(t.asset, names);
    const dst = resolveAccount(t.category, names) || resolveAccount(t.subcategory, names);
    if (src && dst) continue;
    if (dst && !src) (flows[dst] ||= []).push([t.date.slice(0, 10), t.amount]);
    else if (src && !dst) {
      if (t.type.includes('이체수입')) (flows[src] ||= []).push([t.date.slice(0, 10), t.amount]);
      else if (t.type.includes('이체지출')) ambiguous.push(t);
    }
  }
  return { flows, ambiguous };
}
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
export function xirr(cf) {
  if (!cf.length || !cf.some(([, v]) => v < 0) || !cf.some(([, v]) => v > 0)) return null;
  const t0 = cf.reduce((m, [d]) => (d < m ? d : m), cf[0][0]);
  const npv = (r) => cf.reduce((s, [d, v]) => s + v / Math.pow(1 + r, days(t0, d) / 365.25), 0);
  let lo = -0.9999, hi = 10, a = npv(lo), b = npv(hi);
  if (!isFinite(a) || !isFinite(b) || a * b > 0) return null;
  for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2, v = npv(mid); if (v * a > 0) { lo = mid; a = v; } else hi = mid; }
  return ((lo + hi) / 2) * 100;
}
/** 평가액 행마다 원금(기준원금 + 기준일 이후 가계부 순납입)과 수익률을 계산한다. */
export function performance(vals, txs) {
  const usable = vals.filter((v) => !PERF_EXCLUDED.some((x) => (v.category + ' ' + v.account).includes(x)));
  const names = [...new Set(usable.map((v) => v.account))];
  const { flows, ambiguous } = investFlows(txs, names);
  const rows = usable.map((v) => {
    const start = v.baselineDate, initial = v.baseline;
    let principal = null, rel = [];
    if (initial != null && start) {
      if (v.date === start) principal = initial;
      else if (v.date > start) { rel = (flows[v.account] || []).filter(([d]) => d > start && d <= v.date); principal = initial + rel.reduce((s, [, x]) => s + x, 0); }
      else { rel = (flows[v.account] || []).filter(([d]) => d > v.date && d <= start); principal = initial - rel.reduce((s, [, x]) => s + x, 0); }
    }
    const isProp = v.category.includes('부동산');
    const cf = start && initial > 0 && v.date >= start ? [[start, -initial], ...rel.map(([d, x]) => [d, -x]), [v.date, v.amount]] : [];
    return { ...v, principal, valuation: v.amount, gain: principal != null ? v.amount - principal : null,
      returnPct: principal > 0 ? (v.amount / principal - 1) * 100 : null,
      xirr: isProp || !cf.length ? null : xirr(cf), group: assetGroup(v),
      status: principal == null ? '원금 미설정' : start && v.date < start ? '기준일 이전 역산' : '확인' };
  });
  return { rows, ambiguous };
}

// ───────── 뱅크샐러드 내보내기 (자산·투자·대출 스냅샷) ─────────
/** 뱅샐 ZIP(암호) 또는 풀어 둔 xlsx → { rows, exportedAt, inner } */
export async function readBanksalad(buffer, password = null, fallbackDate = null) {
  const zip = await unzip(buffer);
  if (zip.has('xl/workbook.xml')) {
    const r = await readXlsxRows(buffer, '뱅샐현황');
    const l = r.sheetNames.includes('가계부 내역') ? (await readXlsxRows(buffer, '가계부 내역')).rows : [];
    return { rows: r.rows, ledgerRows: l, sheetNames: r.sheetNames, exportedAt: fallbackDate, inner: '' };
  }
  const name = zip.names().find((n) => /\.xlsx$/i.test(n));
  if (!name) throw new Error('ZIP 안에 엑셀 파일이 없습니다.');
  const inner = await unzip(buffer, password).then((z) => z.bytes(name));
  const r = await readXlsxRows(inner, '뱅샐현황');
  const l = r.sheetNames.includes('가계부 내역') ? (await readXlsxRows(inner, '가계부 내역')).rows : [];
  return { rows: r.rows, ledgerRows: l, sheetNames: r.sheetNames, exportedAt: zip.info(name).modified, inner: name };
}
export async function zipNeedsPassword(buffer) {
  const zip = await unzip(buffer);
  return !zip.has('xl/workbook.xml') && zip.encrypted();
}

const BS_GROUP = {
  '자유입출금 자산': '현금성', '현금 자산': '현금성', '전자금융 자산': '현금성', '신탁 자산': '저축',
  '저축성 자산': '저축', '투자성 자산': '투자', '부동산': '부동산', '동산': '차량·동산',
  '기타 실물 자산': '기타', '보험 자산': '보험', '연금 자산': '연금',
};
export const BS_GROUPS = ['현금성', '저축', '투자', '연금', '보험', '부동산', '차량·동산', '기타'];
const num = (v) => (typeof v === 'number' ? v : amountOf(v));

/** 뱅샐현황 시트 → 계좌·투자·대출·보험 목록. 고객정보·현금흐름 영역은 읽지 않는다. */
export function parseBanksalad(rows) {
  const at = (r, i) => (r ? r[i] : null);
  const sec = (label) => rows.findIndex((r) => clean(at(r, 1)).replace(/\s/g, '') === label);
  const iFin = sec('3.재무현황'), iIns = sec('4.보험현황'), iInv = sec('5.투자현황'), iLoan = sec('6.대출현황');
  if (iFin < 0 || iInv < 0) return { ok: false, error: '뱅샐현황 시트에서 재무현황·투자현황 영역을 찾지 못했습니다.' };
  const end = (from) => { const n = [iFin, iIns, iInv, iLoan, sec('7.연금현황'), rows.length].filter((x) => x > from); return Math.min(...n); };
  const block = (from, headWord) => {
    const slice = rows.slice(from + 1, end(from));
    const h = slice.findIndex((r) => r && r.some((v) => clean(v) === headWord));
    return h < 0 ? [] : slice.slice(h + 1);
  };
  const accounts = [];
  let gl = '', gr = '';
  for (const r of block(iFin, '항목')) {
    if (!r) continue;
    const a = clean(at(r, 1));
    if (a === '총자산' || a === '순자산') break;
    if (a) gl = a;
    if (clean(at(r, 2))) accounts.push({ side: 'asset', bsGroup: gl, group: BS_GROUP[gl] || '기타', name: clean(at(r, 2)), amount: num(at(r, 4)) });
    if (clean(at(r, 5))) gr = clean(at(r, 5));
    if (clean(at(r, 6))) accounts.push({ side: 'debt', bsGroup: gr, group: '부채', name: clean(at(r, 6)), amount: num(at(r, 8)) });
  }
  const holdings = [];
  for (const r of block(iInv, '투자상품종류')) {
    if (!r || clean(at(r, 1)) === '총계' || clean(at(r, 1)) === '') { if (clean(at(r, 1)) === '총계') break; continue; }
    holdings.push({ kind: clean(at(r, 1)), broker: clean(at(r, 2)), name: clean(at(r, 3)), principal: num(at(r, 5)), value: num(at(r, 6)),
      returnPct: at(r, 7) === '' || at(r, 7) == null ? null : num(at(r, 7)), joined: cellDate(at(r, 8)), maturity: cellDate(at(r, 9)) });
  }
  const loans = [];
  if (iLoan >= 0) for (const r of block(iLoan, '대출종류')) {
    if (!r) continue;
    if (clean(at(r, 1)) === '총계') break;
    if (!clean(at(r, 3))) continue;
    loans.push({ kind: clean(at(r, 1)), lender: clean(at(r, 2)), name: clean(at(r, 3)), principal: num(at(r, 5)), balance: num(at(r, 6)),
      rate: at(r, 7) == null || at(r, 7) === '' ? null : num(at(r, 7)), opened: cellDate(at(r, 8)), maturity: cellDate(at(r, 9)) });
  }
  const insurance = [];
  if (iIns >= 0) for (const r of block(iIns, '금융사')) {
    if (!r) continue;
    if (clean(at(r, 1)) === '총계') break;
    if (!clean(at(r, 2))) continue;
    insurance.push({ company: clean(at(r, 1)), name: clean(at(r, 2)), status: clean(at(r, 4)), paid: num(at(r, 5)), start: cellDate(at(r, 6)), end: cellDate(at(r, 7)) });
  }
  // 투자성 자산 중 보유 종목과 이름·금액이 맞지 않는 항목은 증권 계좌 예수금
  const pool = holdings.map((h) => `${h.name}␟${Math.round(h.value)}`);
  for (const a of accounts) {
    if (a.group !== '투자') continue;
    const k = `${a.name}␟${Math.round(a.amount)}`, i = pool.indexOf(k);
    if (i >= 0) { pool.splice(i, 1); a.kind = '종목'; } else a.kind = '예수금';
  }
  // 마이너스통장: 자산 쪽 음수 잔액과 같은 금액의 대출이 있으면 부채 쪽만 센다
  for (const a of accounts) {
    if (a.side !== 'asset' || a.amount >= 0) continue;
    if (accounts.some((d) => d.side === 'debt' && Math.round(d.amount) === Math.round(-a.amount))) a.dup = '부채의 마이너스통장과 같은 금액 — 한 번만 셈';
  }
  return { ok: accounts.length > 0, error: accounts.length ? '' : '재무현황 항목을 읽지 못했습니다.', accounts, holdings, loans, insurance };
}

/** 스냅샷 기준월: 1~7일에 내보냈으면 전월 말, 아니면 그달 */
export function snapshotMonth(iso) {
  if (!iso) return null;
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10);
  if (d > 7) return iso.slice(0, 7);
  const pm = m === 1 ? 12 : m - 1;
  return `${m === 1 ? y - 1 : y}-${pad(pm)}`;
}
export const accountKey = (a) => `${a.group}|${a.name}`;

/** 스냅샷 + 사용자 보정(지분·제외·수동 항목) → 자산군 합계와 순자산 */
export function snapshotSummary(snap, cfg = {}) {
  const conf = cfg.accounts || {};
  const items = [];
  for (const a of snap.accounts) {
    const c = conf[accountKey(a)] || {};
    const share = c.share ?? 100;
    const excluded = a.dup ? a.dup : c.exclude ? '직접 제외' : '';
    items.push({ ...a, share, excluded, value: excluded ? 0 : (a.amount * share) / 100, manual: false });
  }
  for (const m of cfg.manual || []) {
    if (m.from && snap.month < m.from) continue;
    if (m.to && snap.month > m.to) continue;
    const share = m.share ?? 100;
    items.push({ side: m.side, group: m.side === 'debt' ? '부채' : m.group || '기타', name: m.name, amount: m.amount, share, excluded: '', value: (m.amount * share) / 100, manual: true, estate: !!m.estate, propName: m.propName, shareOwn: !!m.shareOwn });
  }
  const groups = Object.fromEntries(BS_GROUPS.map((g) => [g, 0]));
  let debt = 0;
  for (const it of items) {
    if (it.side === 'debt') debt += it.value;
    else groups[it.group] = (groups[it.group] || 0) + it.value;
  }
  const assets = Object.values(groups).reduce((s, v) => s + v, 0);
  const inv = snap.holdings.reduce((o, h) => ({ p: o.p + h.principal, v: o.v + h.value }), { p: 0, v: 0 });
  return { month: snap.month, date: snap.exportedAt, groups, assets, debt, net: assets - debt, liquid: groups.현금성 + groups.저축,
    invest: { principal: inv.p, value: inv.v, gain: inv.v - inv.p, pct: inv.p ? (inv.v / inv.p - 1) * 100 : null }, items };
}

/**
 * 받은 보증금(세입자에게 돌려줄 돈)의 반영 비율(%).
 * 사용자가 설정에서 직접 정한 값이 있으면 그 값, 없으면 같은 집의 시세 항목(뱅샐 부동산)에 준 지분을 따른다.
 * 시세를 지분 50%로 줄였으면 보증금도 50%만 내 부채로 본다(한쪽만 줄이면 순자산이 틀어짐).
 */
export function depositShare(p, accounts = [], cfg = {}) {
  const o = cfg.depShare?.[p.name];
  if (o != null) return o;
  const a = accounts.find((x) => x.side !== 'debt' && x.group === '부동산' && ((p.bsName && x.name === p.bsName) || samePlace(p.name, x.name)));
  return a ? (cfg.accounts?.[accountKey(a)]?.share ?? 100) : 100;
}

/**
 * 전체 금액 기준 / 내 지분 기준 두 가지로 총자산·총부채·순자산을 나란히 계산한다.
 * - 전체 금액: 뱅샐 시세·잔액 그대로(공동명의 부동산도 100%) — 앱의 기본 기준
 * - 내 지분: 공동명의 부동산과 그 집의 받은 보증금만 내 지분(%)으로 환산. 계좌 보정으로 이미 지분을 준 항목은 다시 줄이지 않는다.
 * 부채는 금융부채(대출·카드 등)와 받은 보증금(세입자에게 돌려줄 돈)으로 나눈다.
 */
/** 거주 전세 묶음 판별: 내가 낸 전세보증금(자산)과 전세대출(부채) */
const LEASE_RE = /보증금|전세|임차/;
export const isLeaseAsset = (it) => it.side === 'asset' && it.group === '부동산' && !it.estate && LEASE_RE.test(`${it.name} ${it.bsGroup || ''}`) && !/^부동산$/.test(it.name || '');
export const isLeaseLoan = (it) => it.side === 'debt' && !it.estate && /전세/.test(`${it.name} ${it.kind || ''} ${it.lender || ''}`);
/** 부동산 보기 — 공동명의 지분과 상관없이 100%로 넣고(지분은 참고), 두 묶음을 따로 켜고 끈다
 *  own: 보유 부동산 시세 + 받은 보증금 · lease: 거주 전세보증금 + 전세대출 */
export function estateLens(sum, opt = {}) {
  const own = opt.own !== false, lease = opt.lease !== false;
  const o = { fin: 0, estate: 0, lease: 0, etc: 0, loans: 0, leaseLoans: 0, deposits: 0 }, shares = [];
  for (const it of sum.items || []) {
    if (it.excluded || !it.amount) continue;
    if (isLeaseAsset(it)) { if (lease) o.lease += it.amount; continue; }
    if (isLeaseLoan(it)) { if (lease) o.leaseLoans += it.value; continue; }
    const isOwn = (it.side === 'asset' && it.group === '부동산') || it.estate;
    if (isOwn && it.share < 100 && it.side === 'asset') shares.push({ name: it.name, share: it.share });
    if (isOwn && !own) continue;
    const key = it.side === 'debt' ? (it.estate ? 'deposits' : 'loans') : it.group === '부동산' ? 'estate' : ['차량·동산', '기타'].includes(it.group) ? 'etc' : 'fin';
    o[key] += isOwn ? it.amount : it.value;
  }
  const assets = o.fin + o.estate + o.lease + o.etc, debt = o.loans + o.leaseLoans + o.deposits;
  return { ...o, assets, debt, net: assets - debt, opt: { own, lease }, shares };
}
/** 요약(sum)의 큰 숫자를 부동산 보기 기준으로 바꾼 사본 */
export function lensSum(sum, opt = {}) {
  if (!sum?.items) return sum;
  const L = estateLens(sum, opt);
  return { ...sum, groups: { ...sum.groups, 부동산: L.estate + L.lease }, assets: L.assets, debt: L.debt, net: L.net, lens: L };
}

export function ownershipView(sum, props = []) {
  const findProp = (it) => (it.estate ? props.find((p) => p.name === it.propName) : props.find((p) => p.bsName && p.bsName === it.name) || props.find((p) => samePlace(p.name, it.name)));
  const blank = () => ({ fin: 0, estate: 0, etc: 0, loans: 0, deposits: 0 });
  const full = blank(), mine = blank(), joint = [];
  for (const it of sum.items) {
    if (it.excluded || !it.value) continue;
    const isEstate = (it.side === 'asset' && it.group === '부동산') || it.estate;
    const p = isEstate ? findProp(it) : null;
    const sh = p?.myShare && p.myShare > 0 && p.myShare < 100 && it.share >= 100 ? p.myShare : 100;
    const key = it.side === 'debt' ? (it.estate ? 'deposits' : 'loans') : it.group === '부동산' ? 'estate' : ['차량·동산', '기타'].includes(it.group) ? 'etc' : 'fin';
    full[key] += it.value; mine[key] += (it.value * sh) / 100;
    if (sh < 100) joint.push({ name: p.name, share: sh, kind: it.side === 'debt' ? '받은 보증금' : '시세', value: it.value, mine: (it.value * sh) / 100 });
  }
  const fold = (o) => { const assets = o.fin + o.estate + o.etc, debt = o.loans + o.deposits; return { ...o, assets, debt, net: assets - debt }; };
  return { full: fold(full), mine: fold(mine), joint, hasJoint: joint.length > 0 };
}

/** 증권사·종목별 집계 */
export function holdingsBy(holdings, key) {
  const g = new Map();
  for (const h of holdings) {
    const k = key(h);
    const o = g.get(k) || { name: k, principal: 0, value: 0, count: 0 };
    o.principal += h.principal; o.value += h.value; o.count++;
    g.set(k, o);
  }
  return [...g.values()].map((o) => ({ ...o, gain: o.value - o.principal, pct: o.principal ? (o.value / o.principal - 1) * 100 : null })).sort((a, b) => b.value - a.value);
}

/** 순자산 미래 추정: 월 저축액과 연 수익률(투자 자산에만), 대출은 잔액 유지 가정 */
export function projectNetWorth({ net, investValue, monthlySave, annualReturn, years }) {
  const r = Math.pow(1 + annualReturn / 100, 1 / 12) - 1;
  const out = [{ year: 0, net }];
  let inv = investValue, rest = net - investValue;
  for (let m = 1; m <= years * 12; m++) {
    inv = inv * (1 + r) + monthlySave;
    if (m % 12 === 0) out.push({ year: m / 12, net: rest + inv });
  }
  return out;
}

// ───────── 뱅크샐러드 가계부 내역 (분류 점검용) ─────────
/** 가계부 내역 시트 → 압축 행 {id,d,m,t,c,s,n,a,p}. a는 부호 있는 금액(입금 +, 출금 −) */
export function parseBanksaladLedger(rows) {
  const hi = rows.findIndex((r) => r && clean(r[0]) === '날짜' && r.some((v) => clean(v) === '타입'));
  if (hi < 0) return { ok: false, error: '가계부 내역 시트를 찾지 못했습니다.', rows: [] };
  const h = rows[hi].map(clean), col = (n) => h.indexOf(n);
  const C = { d: col('날짜'), tm: col('시간'), t: col('타입'), c: col('대분류'), s: col('소분류'), n: col('내용'), a: col('금액'), p: col('결제수단') };
  const out = [], seen = new Map();
  for (const r of rows.slice(hi + 1)) {
    if (!r) continue;
    const dv = r[C.d], tv = r[C.tm];
    let d = typeof dv === 'number' ? excelSerialToIso(Math.floor(dv) + (typeof tv === 'number' ? tv % 1 : 0)) : parseDateValue(`${clean(dv)} ${clean(tv)}`);
    if (!d) continue;
    d = d.slice(0, 16);
    const a = amountOf(r[C.a]);
    const t = clean(r[C.t]);
    if (!t || !a) continue;
    const row = { d, m: d.slice(0, 7), t, c: clean(r[C.c]) || '미분류', s: clean(r[C.s]) || '미분류', n: clean(r[C.n]), a, p: clean(r[C.p]) };
    const key = [row.d, row.t, row.n, row.a, row.p].join('␟');
    const k = (seen.get(key) || 0) + 1; seen.set(key, k);
    row.id = hashId(`${key}␟${k}`);
    out.push(row);
  }
  out.sort((a, b) => a.d.localeCompare(b.d));
  return { ok: out.length > 0, rows: out };
}
/** 내보내기 기간(파일 이름의 날짜~날짜, 없으면 행의 처음~끝) 안의 기존 행은 새 파일 것으로 바꾼다 */
export function mergeLedger(existing, incoming, range) {
  if (!incoming.length) return existing;
  const from = range?.from || incoming.reduce((m, r) => (r.d < m ? r.d : m), incoming[0].d).slice(0, 10);
  const to = range?.to || incoming.reduce((m, r) => (r.d > m ? r.d : m), incoming[0].d).slice(0, 10);
  const kept = existing.filter((r) => r.d.slice(0, 10) < from || r.d.slice(0, 10) > to);
  return [...kept, ...incoming].sort((a, b) => a.d.localeCompare(b.d));
}
export function ledgerRange(name) {
  // '2025-01-01~2025-12-31' 형태. 업로드하면서 '~'가 빠진 이름(…2025-01-012025-12-31.zip)도 읽는다
  const m = /(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/.exec(name || '') || /(\d{4}-\d{2}-\d{2})(\d{4}-\d{2}-\d{2})/.exec(name || '');
  return m && m[1] <= m[2] ? { from: m[1], to: m[2] } : null;
}

const normParty = (s) => String(s || '').replace(/\(주\)|㈜|주식회사|_주$/g, '').replace(/[0-9_\-.()\s*]+/g, '').trim().slice(0, 16) || '(내용 없음)';
const dayNum = (d) => Math.floor(Date.parse(d.slice(0, 10)) / 864e5);
const RX = {
  salary: /급여|상여|월급|성과급|봉급|연말정산|공제회|개발원|연구원|재단/,
  interest: /이자|결산|배당/,
  refund: /환급|환불|캐시백|취소/,
  card: /카드|card|현대M|비씨|BC|신한카드|국민카드|삼성카드|롯데카드|하나카드|우리카드|농협카드|NH카드/i,
  invest: /증권|키움|미래에셋|대신|한투|한국투자|NH투자|KB증권|삼성증권|토스증권|카카오페이증권|업비트|빗썸|코인원|두나무|ISA|CMA/i,
  loan: /대출|이자|원리금|상환|캐피탈|저축은행/,
  insurance: /보험|손보|손해|KB손|화재|생명|라이프|해상/,
  housing: /월세|관리비|임대|전세|보증금|부동산/,
  telecom: /KT|SKT|SK텔|LG유플|U\+|통신|알뜰폰/i,
  tax: /세입|지방세|국세|세금|지자체|구청|시청|상하수도/,
};
const MERCHANT_HINTS = [
  [/스타벅스|커피|카페|이디야|메가|빽다방|컴포즈|투썸|베이커리|제과|빵|붕어|아이스크림|배스킨/, '카페/간식'],
  [/쿠팡|G마켓|지마켓|옥션|11번가|십일번가|토스쇼핑|네이버페이|스마트스토어|SSG|이마트몰|컬리|무신사|에이블리|지그재그/, '잡화'],
  [/이마트|홈플러스|롯데마트|코스트코|하나로|마트|GS25|CU|씨유|세븐일레븐|이마트24|편의점|다이소/, '생활'],
  [/주유|오일|에너지|S-OIL|GS칼텍스|SK에너지|현대오일|세차|주차|하이패스|도로공사/, '자동차'],
  [/택시|카카오T|버스|지하철|코레일|SRT|티머니|교통|캐시비/, '교통'],
  [/병원|의원|치과|한의원|약국|약품|메디|클리닉/, '의료/건강'],
  [/Apple|애플|구글|Google|넷플릭스|유튜브|멜론|스포티|웨이브|티빙|디즈니|왓챠|CGV|메가박스|롯데시네마/, '문화/여가'],
  [/학원|교육|강의|클래스|도서|교보|영풍|알라딘|예스24/, '교육'],
  [/호텔|모텔|숙박|야놀자|여기어때|에어비앤비|항공|대한항공|아시아나|제주항공|진에어|티웨이/, '여행/숙박'],
  [/식당|김밥|분식|치킨|피자|버거|맥도날드|롯데리아|배달의민족|배민|요기요|쿠팡이츠|국밥|고기|횟집|족발/, '식사'],
  [/보험|손보|화재|생명|라이프|해상/, '주거/통신'],
  [/세입|지방세|지자체|서울시|구청|상하수도|세금/, '주거/통신'],
  [/PAYCO|페이코|KCP|이니시스|나이스페이|토스페이|결제/, '잡화'],
];
const RULE_TEXT = {
  income: (cat) => `뱅샐 앱 → 가계부에서 이 내역을 누르고 <b>유형을 '수입'</b>, 분류를 <b>'${cat}'</b>로 바꾸세요. 같은 내용의 내역을 함께 바꾸는 선택지가 나오면 함께 바꾸기를 고르세요.`,
  expense: (cat) => `뱅샐 앱 → 가계부에서 이 내역을 누르고 <b>유형을 '지출'</b>, 분류를 <b>'${cat}'</b>로 바꾸세요. 매달 반복되는 내역이면 같은 내용 함께 바꾸기를 고르세요.`,
  category: (cat) => `뱅샐 앱 → 가계부 → 이 내역의 분류를 <b>'${cat}'</b>로 바꾸세요.`,
  transfer: (cat) => `유형은 <b>'이체'</b> 그대로 두고 분류만 <b>'${cat}'</b>로 정리하면 수입·지출 통계에서 빠져 정확해집니다.`,
};

/**
 * 뱅샐 가계부 분류 점검. 반환: { stats, items[], categories[], ownerGuess }
 * items: { id, kind, level, title, count, total, last, current, suggest, action, examples[] }
 */
export function analyzeLedger(rows, { owner = '' } = {}) {
  const items = [];
  const push = (it) => items.push({ ...it, id: hashId(`${it.kind}␟${it.key}`) });
  const trf = rows.filter((r) => r.t === '이체');
  // 1) 내 계좌 간 이동: 같은 금액이 반대 방향으로 ±1일 안에 다른 계좌에서 오간 쌍
  const paired = new Set(), byAmt = new Map();
  for (const r of trf) { const k = Math.abs(r.a); if (!byAmt.has(k)) byAmt.set(k, []); byAmt.get(k).push(r); }
  for (const r of trf) {
    if (paired.has(r.id) || r.a >= 0) continue;
    const c = (byAmt.get(-r.a) || []).find((u) => !paired.has(u.id) && u.a > 0 && u.p !== r.p && Math.abs(dayNum(u.d) - dayNum(r.d)) <= 1);
    if (c) { paired.add(r.id); paired.add(c.id); }
  }
  // 본인 이름 추정: 짝지은 이체 내용에 가장 자주 나오는 한글 2~4자
  let ownerGuess = owner;
  if (!ownerGuess) {
    const f = new Map();
    for (const r of trf) if (paired.has(r.id)) for (const w of r.n.match(/[가-힣]{2,4}/g) || []) if (!/은행|카드|증권|저축|이체|입금|출금|송금|가져오기|보내기|생활|통장|자동/.test(w)) f.set(w, (f.get(w) || 0) + 1);
    ownerGuess = [...f.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  }
  const isOwn = (n) => ownerGuess && n.includes(ownerGuess);
  const ex = (list) => list.slice(-5).reverse().map((r) => ({ d: r.d.slice(0, 10), n: r.n, a: r.a, p: r.p, c: `${r.t}/${r.c}` }));
  const sum = (list) => list.reduce((s, r) => s + Math.abs(r.a), 0);

  // 2) 짝이 없는 이체: 거래처·방향별로 묶어 판단
  const groups = new Map();
  for (const r of trf) {
    if (paired.has(r.id)) continue;
    const k = `${r.a > 0 ? 'in' : 'out'}␟${normParty(r.n)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  for (const [k, list] of groups) {
    const dir = k.startsWith('in') ? 'in' : 'out';
    const party = list[0].n;
    const text = list.map((r) => r.n + ' ' + r.c).join(' ');
    const months = new Set(list.map((r) => r.m)).size;
    const total = sum(list);
    const cur = [...new Set(list.map((r) => `이체/${r.c}`))].join(', ');
    const base = { key: k, count: list.length, total, last: list.at(-1).d.slice(0, 10), current: cur, examples: ex(list), months, party };
    if (dir === 'in') {
      if (RX.salary.test(text) && !RX.refund.test(text)) push({ ...base, kind: 'income', level: 'high', title: `'${party}' 입금 ${list.length}건이 이체로 분류됨 — 급여로 보임`, suggest: '수입 · 급여', action: RULE_TEXT.income('급여') });
      else if (RX.interest.test(text) && total < 5e6) push({ ...base, kind: 'income', level: 'warn', title: `'${party}' 입금이 이체로 분류됨 — 이자·배당으로 보임`, suggest: '수입 · 금융수입', action: RULE_TEXT.income('금융수입') });
      else if (isOwn(party) || RX.invest.test(text) || RX.card.test(text)) {
        if (total >= 1e6 && isOwn(party)) push({ ...base, kind: 'unlinked', level: 'info', title: `본인 이름 입금 '${party}' ${list.length}건 — 짝이 되는 출금 계좌가 뱅샐에 없음`, suggest: '뱅샐에 계좌 연결', action: '보낸 쪽 계좌(다른 은행·증권사)가 뱅샐에 연결되어 있지 않아 내 계좌 간 이동인지 판별되지 않습니다. 뱅샐 앱 → 자산 → 계좌 추가로 해당 금융사를 연결하세요.' });
      } else if (months >= 3 && total / list.length >= 1e6 && list.every((r) => Math.abs(r.a - total / list.length) <= (total / list.length) * 0.3)) {
        push({ ...base, kind: 'income', level: 'high', title: `매달 들어오는 '${party}' 입금 ${list.length}건(${months}개월)이 이체로 분류됨 — 급여 등 정기 소득으로 보임`, suggest: '수입 · 급여(또는 부수입)', action: RULE_TEXT.income('급여') + ' 소득이 아니라 가족 생활비처럼 정기적으로 받는 돈이면 이체 그대로 두세요.' });
      } else if ((months >= 3 && total >= 1e5) || total >= 1e7) push({ ...base, kind: 'check-in', level: total >= 1e7 ? 'warn' : 'info', title: `'${party}' 입금 ${list.length}건 (${months}개월) — 소득인지 확인`, suggest: '수입 또는 이체 유지', action: `정기적인 소득(용돈·부수입·임대료 등)이면 ${RULE_TEXT.income('부수입')} 가족 간 생활비·보증금·대출금처럼 소득이 아니면 이체 그대로 두세요.` });
    } else {
      if (RX.card.test(text)) { if (!list.every((r) => r.c === '카드대금')) push({ ...base, kind: 'tidy', level: 'info', title: `카드대금 출금 '${party}' ${list.length}건 분류 정리`, suggest: '이체 · 카드대금', action: `${RULE_TEXT.transfer('카드대금')} 카드 사용액은 이미 지출로 잡히므로 지출로 바꾸면 이중 계산됩니다.` }); }
      else if (RX.invest.test(text) || (isOwn(party) && /증권|투자|코인|업비트|빗썸/.test(text))) push({ ...base, kind: 'invest', level: 'info', title: `투자 계좌로 보낸 돈 '${party}' ${list.length}건`, suggest: '이체 · 투자', action: `${RULE_TEXT.transfer('투자')} 받는 증권사 계좌를 뱅샐에 연결하면 자동으로 내 계좌 간 이동이 됩니다.` });
      else if (isOwn(party)) { if (total >= 1e6) push({ ...base, kind: 'unlinked', level: 'info', title: `본인 이름 출금 '${party}' ${list.length}건 — 받는 계좌가 뱅샐에 없음`, suggest: '뱅샐에 계좌 연결', action: '받는 쪽 계좌가 뱅샐에 연결되어 있지 않습니다. 뱅샐 앱 → 자산 → 계좌 추가로 연결하면 내 계좌 간 이동으로 정리됩니다.' }); }
      else if (RX.loan.test(text)) push({ ...base, kind: 'expense', level: 'high', title: `대출 관련 출금 '${party}' ${list.length}건이 이체로 분류됨`, suggest: '지출 · 주거/통신(대출이자)', action: `이자 부분은 ${RULE_TEXT.expense('주거/통신')} 원금 상환은 이체 그대로 두는 것이 맞습니다.` });
      else if (RX.insurance.test(text)) push({ ...base, kind: 'expense', level: 'high', title: `보험료 출금 '${party}' ${list.length}건이 이체로 분류됨`, suggest: '지출 · 주거/통신(보험)', action: RULE_TEXT.expense('주거/통신') });
      else if (RX.housing.test(text) || RX.telecom.test(text) || RX.tax.test(text)) push({ ...base, kind: 'expense', level: 'high', title: `'${party}' 출금 ${list.length}건이 이체로 분류됨 — 주거·통신·세금 비용으로 보임`, suggest: '지출 · 주거/통신', action: RULE_TEXT.expense('주거/통신') });
      else if (months >= 3) {
        const amts = list.map((r) => Math.abs(r.a)), avg = total / list.length;
        const steady = amts.every((v) => Math.abs(v - avg) <= avg * 0.1);
        push({ ...base, kind: 'expense', level: steady ? 'warn' : 'info', title: `'${party}'에게 ${months}개월간 ${list.length}건 출금${steady ? ` (매번 약 ${Math.round(avg).toLocaleString('ko-KR')}원)` : ''} — 정기 지출인지 확인`, suggest: steady ? '지출 · 해당 분류' : '확인 필요', action: `월세·관리비·학원비·회비처럼 실제 지출이면 ${RULE_TEXT.expense('주거/통신 또는 교육 등')} 가족 생활비 이체라면 '우리' 기준을 정해 이체로 둘지 정하세요.` });
      } else if (total >= 5e6) push({ ...base, kind: 'check-out', level: 'warn', title: `큰 금액 출금 '${party}' ${man0(total)} — 성격 확인`, suggest: '확인 필요', action: '보증금·대출 상환·투자·가족 이체처럼 지출이 아니면 이체로 두고, 실제 구매·비용이면 지출로 바꾸세요.' });
    }
  }

  // 3) 미분류 지출: 가맹점별 추천 분류(같은 가맹점의 다른 분류 → 키워드)
  const exp = rows.filter((r) => r.t === '지출');
  const dominant = new Map();
  for (const r of exp) if (r.c !== '미분류') { const k = normParty(r.n); const m = dominant.get(k) || new Map(); m.set(r.c, (m.get(r.c) || 0) + 1); dominant.set(k, m); }
  const pick = (n) => { const m = dominant.get(normParty(n)); if (m) return [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]; const h = MERCHANT_HINTS.find(([rx]) => rx.test(n)); return h ? h[1] : null; };
  const unc = new Map();
  for (const r of exp) if (r.c === '미분류') { const k = normParty(r.n); if (!unc.has(k)) unc.set(k, []); unc.get(k).push(r); }
  for (const [k, list] of unc) {
    const sg = pick(list[0].n);
    push({ key: k, kind: 'uncat', level: sum(list) >= 3e5 ? 'warn' : 'info', title: `미분류 지출 '${list[0].n}' ${list.length}건`, count: list.length, total: sum(list), last: list.at(-1).d.slice(0, 10), current: '지출/미분류', suggest: sg ? `지출 · ${sg}` : '분류 지정', action: sg ? RULE_TEXT.category(sg) : '어떤 지출인지 확인해 가장 가까운 분류를 지정하세요.', examples: ex(list) });
  }
  // 4) 같은 가맹점이 여러 분류로 나뉨
  for (const [k, m] of dominant) {
    if (m.size < 2) continue;
    const list = exp.filter((r) => r.c !== '미분류' && normParty(r.n) === k);
    const [top, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    if (list.length < 3) continue;
    push({ key: k, kind: 'inconsistent', level: 'info', title: `'${list[0].n}'이(가) ${m.size}개 분류로 나뉨`, count: list.length, total: sum(list), last: list.at(-1).d.slice(0, 10), current: [...m.entries()].map(([c, v]) => `${c} ${v}건`).join(', '), suggest: `지출 · ${top}`, action: `대부분(${n}건)이 '${top}'입니다. 나머지도 '${top}'로 맞추면 분류별 추이가 정확해집니다. 의도적으로 나눈 것이면 그대로 두세요.`, examples: ex(list) });
  }
  // 5) 앱테크·리워드 소액 수입
  const tiny = rows.filter((r) => r.t === '수입' && r.a > 0 && r.a < 100);
  if (tiny.length >= 30) push({ key: 'tiny', kind: 'tidy', level: 'info', title: `100원 미만 리워드 수입 ${tiny.length}건 (합 ${Math.round(sum(tiny)).toLocaleString('ko-KR')}원)`, count: tiny.length, total: sum(tiny), last: tiny.at(-1).d.slice(0, 10), current: [...new Set(tiny.map((r) => `수입/${r.c}`))].slice(0, 3).join(', '), suggest: '수입 · 앱테크 (또는 숨김)', action: '금액 영향은 작지만 내역이 많아 정리할 때 방해가 됩니다. 분류를 앱테크로 통일하거나, 뱅샐 앱에서 해당 통장 리워드를 가계부에서 숨기세요.', examples: ex(tiny) });

  // 6) 카테고리 구조
  const spend = exp.filter((r) => r.c !== '미분류');
  const tot = sum(spend) || 1;
  const cats = [...groupBy(spend, (r) => r.c)].map(([name, list]) => ({ name, count: list.length, total: sum(list), share: (sum(list) / tot) * 100, subUsed: list.filter((r) => r.s !== '미분류').length / list.length })).sort((a, b) => b.total - a.total);
  const structure = [];
  for (const c of cats) {
    if (c.share >= 25) structure.push({ level: 'warn', text: `'${c.name}'이 지출의 ${c.share.toFixed(0)}%를 차지합니다. 너무 넓은 분류라 원인 파악이 어렵습니다. 소분류(예: 생필품·외식·배달)를 나눠 쓰는 것을 권합니다.` });
    if (c.count <= 3 && c.share < 2) structure.push({ level: 'info', text: `'${c.name}'은 1년에 ${c.count}건뿐입니다. 비슷한 분류에 합쳐도 됩니다.` });
  }
  const subRate = spend.length ? spend.filter((r) => r.s !== '미분류').length / spend.length : 0;
  if (subRate < 0.1 && cats.length) structure.push({ level: 'info', text: `소분류를 거의 쓰지 않습니다(${(subRate * 100).toFixed(0)}%). 상위 3개 분류(${cats.slice(0, 3).map((c) => c.name).join(', ')})만이라도 소분류를 쓰면 소비 분석이 훨씬 구체적이 됩니다.` });

  const inc = rows.filter((r) => r.t === '수입'), unpairedOut = trf.filter((r) => !paired.has(r.id) && r.a < 0);
  const flagged = items.filter((i) => ['income', 'expense', 'uncat'].includes(i.kind)).reduce((s, i) => s + i.total, 0);
  const base = sum(exp) + sum(inc) + flagged;
  const stats = {
    rows: rows.length, from: rows[0]?.d.slice(0, 10), to: rows.at(-1)?.d.slice(0, 10),
    transfers: trf.length, paired: paired.size, pairedPct: trf.length ? (paired.size / trf.length) * 100 : 0,
    uncatExpense: sum(exp.filter((r) => r.c === '미분류')), uncatCount: exp.filter((r) => r.c === '미분류').length,
    unpairedOut: sum(unpairedOut), score: base ? Math.max(0, 100 - (flagged / base) * 100) : 100,
  };
  const order = { high: 0, warn: 1, info: 2 };
  items.sort((a, b) => order[a.level] - order[b.level] || b.total - a.total);
  return { stats, items, categories: cats, structure, ownerGuess, paired };
}
function groupBy(list, key) { const m = new Map(); for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; }
const man0 = (v) => `${Math.round(v / 1e4).toLocaleString('ko-KR')}만원`;
/** 뱅샐 가계부 그대로의 월별 수입·지출 (이체 제외) */
export function ledgerMonthly(rows) {
  const g = new Map();
  for (const r of rows) {
    if (!g.has(r.m)) g.set(r.m, { month: r.m, income: 0, expense: 0 });
    const o = g.get(r.m);
    if (r.t === '수입') o.income += r.a; else if (r.t === '지출') o.expense += -r.a;
  }
  return [...g.values()].sort((a, b) => a.month.localeCompare(b.month));
}

// ───────── 편한가계부 ↔ 뱅샐 분류 대응 (같은 거래를 금액·날짜로 맞춤) ─────────
/**
 * txs: 편한가계부 거래, rows: 뱅샐 가계부. 겹치는 기간에서 같은 금액·방향·±2일인 거래를 1:1로 맞춘다.
 * 반환: { from, to, matched, total, groups[{type, cat, amount, count, matched, subs[], bs[{key,t,c,count,amount}], advice, level}] }
 */
export function crossMapCategories(txs, rows) {
  if (!rows.length) return { groups: [], matched: 0, total: 0 };
  const from = rows[0].d.slice(0, 10), to = rows.at(-1).d.slice(0, 10);
  const pool = new Map();
  for (const r of rows) { const k = Math.round(Math.abs(r.a)); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(r); }
  const used = new Set();
  const inRange = txs.filter((t) => t.date.slice(0, 10) >= from && t.date.slice(0, 10) <= to && (t.type === '수입' || t.type === '지출' || t.type.includes('이체')));
  const pairs = [];
  for (const t of inRange) {
    const sign = t.type === '수입' ? 1 : -1;
    const day = dayNum(t.date);
    let best = null, bd = 9;
    for (const r of pool.get(Math.round(t.amount)) || []) {
      if (used.has(r.id) || Math.sign(r.a) !== sign) continue;
      const dd = Math.abs(dayNum(r.d) - day);
      if (dd <= 2 && dd < bd) { best = r; bd = dd; }
    }
    if (best) used.add(best.id);
    pairs.push([t, best]);
  }
  const typeName = (t) => (t.type.includes('이체') ? '이체' : t.type);
  const bsCats = new Set(rows.filter((r) => r.t === '지출' && r.c !== '미분류').map((r) => r.c));
  const g = new Map();
  for (const [t, r] of pairs) {
    const k = `${typeName(t)}␟${typeName(t) === '이체' ? '내 계좌·기타 이체' : t.category}`;
    if (!g.has(k)) g.set(k, { type: typeName(t), cat: typeName(t) === '이체' ? '내 계좌·기타 이체' : t.category, amount: 0, count: 0, matched: 0, subs: new Map(), bs: new Map(), examples: [] });
    const o = g.get(k);
    o.amount += t.amount; o.count++;
    if (typeName(t) !== '이체') {
      const sb = o.subs.get(t.subcategory) || { name: t.subcategory, amount: 0, bs: new Map() };
      sb.amount += t.amount; if (r) sb.bs.set(`${r.t}/${r.c}`, (sb.bs.get(`${r.t}/${r.c}`) || 0) + t.amount);
      o.subs.set(t.subcategory, sb);
    }
    if (r) {
      o.matched++;
      const bk = `${r.t}/${r.c}`;
      const b = o.bs.get(bk) || { key: bk, t: r.t, c: r.c, count: 0, amount: 0 };
      b.count++; b.amount += t.amount; o.bs.set(bk, b);
      if (o.examples.length < 40 && r.t !== typeName(t)) o.examples.push({ d: t.date.slice(0, 10), n: t.description || r.n, a: t.amount, mine: `${t.category}/${t.subcategory}`, bs: bk });
    }
  }
  const groups = [...g.values()].map((o) => {
    const bs = [...o.bs.values()].sort((a, b) => b.amount - a.amount);
    const mAmt = bs.reduce((s, b) => s + b.amount, 0);
    const top = bs[0];
    const sameType = bs.filter((b) => b.t === o.type).reduce((s, b) => s + b.amount, 0);
    const wrongType = mAmt - sameType;
    const subs = [...o.subs.values()].map((x) => ({ name: x.name, amount: x.amount, bsTop: [...x.bs.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '-' })).sort((a, b) => b.amount - a.amount);
    const named = o.type === '수입' ? (/주수입|급여|월급/.test(o.cat) ? '급여' : /이자|금융/.test(o.cat) ? '금융수입' : '부수입') : bsCats.has(o.cat) ? o.cat : null;
    const newCat = o.type === '지출' && !bsCats.has(o.cat) ? ` (편한가계부처럼 따로 보고 싶으면 뱅샐에 '${o.cat}' 분류를 새로 만들어 써도 됩니다)` : o.type === '수입' && named === '부수입' ? " (뱅샐 수입 분류에 '부수입'이 없으면 새로 만드세요)" : '';
    let advice, level, target = null;
    if (o.type === '이체') { advice = '편한가계부의 이체는 뱅샐에서도 이체로 두면 됩니다. 수입·지출 통계에 영향이 없습니다.'; level = 'ok'; }
    else if (!o.matched) { advice = '뱅샐에서 같은 거래를 찾지 못했습니다. 현금이나 편한가계부에만 직접 입력한 거래로 보입니다. 뱅샐로 전환하면 뱅샐 앱에 직접 입력해야 합니다.'; level = 'warn'; }
    else if (wrongType / mAmt > 0.3) {
      const wt = bs.find((b) => b.t !== o.type);
      target = named || (o.type === '지출' ? suggestBsCategory(o.cat) : '부수입');
      advice = `뱅샐은 이 돈의 ${Math.round((wrongType / mAmt) * 100)}%를 '${wt.t}'(${wt.c})로 잡고 있습니다. 뱅샐에서 유형을 '${o.type}', 분류를 '${target}'로 바꿔야 편한가계부와 같아집니다.${newCat}`;
      level = 'high';
    } else if (top.amount / mAmt >= 0.7) { target = top.c; advice = top.c === '미분류' ? `뱅샐에서 대부분 '미분류'입니다. 분류를 '${suggestBsCategory(o.cat)}'로 지정하세요.` : `뱅샐은 대부분 '${top.c}'로 분류합니다. 그대로 쓰면 되고, 편한가계부 소분류(${subs.slice(0, 3).map((s) => s.name).join('·')})를 뱅샐 '${top.c}' 아래 소분류로 만들어 두면 같은 수준으로 볼 수 있습니다.`; level = top.c === '미분류' ? 'warn' : 'ok'; if (top.c === '미분류') target = suggestBsCategory(o.cat); }
    else { target = named || bs.find((b) => b.c !== '미분류' && b.t === o.type)?.c || suggestBsCategory(o.cat); advice = `뱅샐에서는 ${bs.slice(0, 3).map((b) => `'${b.c}'`).join(', ')} 등으로 흩어져 있습니다. 편한가계부처럼 한 분류로 보려면 '${target}'로 통일하거나, 뱅샐에 '${o.cat}' 분류를 새로 만들어 모으세요.`; level = 'warn'; }
    return { ...o, subs, bs, matchedPct: o.count ? (o.matched / o.count) * 100 : 0, wrongTypePct: mAmt ? (wrongType / mAmt) * 100 : 0, advice, level, target };
  }).sort((a, b) => (a.type === b.type ? b.amount - a.amount : ['수입', '지출', '이체'].indexOf(a.type) - ['수입', '지출', '이체'].indexOf(b.type)));
  return { from, to, groups, matched: pairs.filter((p) => p[1]).length, total: pairs.length };
}
const BS_CAT_HINT = [[/식|외식|간식|음료|카페/, '식사'], [/교통|차량|주유|주차/, '자동차'], [/주거|세금|금융|통신|공과/, '주거/통신'], [/보험/, '주거/통신'], [/건강|병원|약/, '의료/건강'], [/패션|미용|의류/, '의복/미용'], [/문화|여가|취미|여행/, '문화/여가'], [/교육|양육|강의/, '교육'], [/육아/, '육아'], [/생활|용품/, '생활'], [/경조|선물/, '경조사']];
function suggestBsCategory(name) { const h = BS_CAT_HINT.find(([rx]) => rx.test(name)); return h ? h[1] : '생활'; }

// ───────── 부동산 거래 이력: 표 붙여넣기 · 카드 자동 채우기 ─────────
export const ESTATE_KINDS = ['분양 계약', '중도금', '잔금·입주', '매수', '매도', '전세 계약', '전세 갱신·증액', '월세 계약', '대출 실행', '대출 상환', '기타'];
const KIND_ALIAS = [[/잔금|입주/, '잔금·입주'], [/분양/, '분양 계약'], [/중도/, '중도금'], [/매도|양도/, '매도'], [/매수|매입|취득/, '매수'], [/갱신|증액|재계약/, '전세 갱신·증액'], [/월세/, '월세 계약'], [/전세/, '전세 계약'], [/대출.*상환|상환/, '대출 상환'], [/대출/, '대출 실행']];
/** 엑셀·문서 표를 붙여넣은 글 → 이력 행. 열: (번호) 날짜 / 부동산 / 구분 / 금액 / 메모 */
export function parseEstateEvents(text) {
  const rows = [], skipped = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let cells = line.includes('\t') ? line.split('\t') : line.includes('|') ? line.split('|') : line.split(/\s{2,}|,(?=\s*\d{4}-|\s*[^\d])/);
    cells = cells.map((c) => c.trim()).filter((c, i, a) => !(c === '' && (i === 0 || i === a.length - 1)));
    if (/^\d{1,3}$/.test(cells[0]) && /\d{4}[-./]\d{1,2}/.test(cells[1] || '')) cells.shift();
    const d = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(cells[0] || '');
    if (!d) { if (!/날짜|부동산|구분/.test(line)) skipped.push(line); continue; }
    const kindRaw = cells[2] || '기타';
    const kind = ESTATE_KINDS.includes(kindRaw) ? kindRaw : KIND_ALIAS.find(([rx]) => rx.test(kindRaw))?.[1] || '기타';
    rows.push({ date: `${d[1]}-${pad(d[2])}-${pad(d[3])}`, prop: cells[1] || '', kind, amount: amountOf(cells[3]) || 0, memo: cells.slice(4).join(' ').trim() });
  }
  return { rows, skipped };
}
const propKey = (s) => String(s || '').replace(/\d+(\.\d+)?\s*(㎡|m2|m²|평)/gi, '').replace(/\s+|아파트|월세|전세|보증금/g, '');
/** 이름이 같은 부동산인지(크기 표기·공백 무시, 한쪽이 다른 쪽을 포함하거나 3글자 이상 겹침) */
export function samePlace(a, b) {
  const x = propKey(a), y = propKey(b);
  if (!x || !y) return false;
  if (x.includes(y) || y.includes(x)) return true;
  for (let i = 0; i + 3 <= x.length; i++) if (y.includes(x.slice(i, i + 3))) return true;
  return false;
}
/** 이력 → 부동산별 요약(매입·매도·받은 보증금·거주 보증금·공동명의) */
export function estateFromEvents(events) {
  const by = new Map();
  for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = [...by.keys()].find((k) => samePlace(k, e.prop)) || e.prop;
    const o = by.get(key) || { name: key, events: [] };
    by.set(key, o);
    o.events.push(e);
    if (e.kind === '매수' || e.kind === '잔금·입주') { o.buyDate = e.date; if (e.amount) o.buyPrice = e.amount; }
    if (e.kind === '분양 계약' && !o.buyDate) { o.buyDate = e.date; if (e.amount) o.buyPrice = e.amount; }
    if (e.kind === '매도') { o.sellDate = e.date; o.sellPrice = e.amount || null; }
    if (/전세|월세/.test(e.kind)) {
      const owned = o.events.some((x) => ['매수', '잔금·입주', '분양 계약'].includes(x.kind));
      if (owned || /세입자|받은|임대/.test(e.memo)) o.tenantDeposit = e.amount || o.tenantDeposit;
      else { o.leaseDeposit = e.amount || o.leaseDeposit; o.leaseDate = e.date; }
    }
    const share = /(\d)\s*:\s*(\d)/.exec(e.memo || '');
    if (share && /공동/.test(e.memo)) o.myShare = Math.round((+share[1] / (+share[1] + +share[2])) * 100);
  }
  // 거주용 전세를 다른 곳으로 옮겼으면 이전 거주지는 끝난 것으로 본다
  const leases = [...by.values()].filter((o) => o.leaseDeposit).sort((a, b) => a.leaseDate.localeCompare(b.leaseDate));
  leases.slice(0, -1).forEach((o) => { o.leaseEnded = true; });
  return [...by.values()].map((o) => ({ ...o, role: o.sellDate ? '매도 완료' : o.leaseDeposit && !o.buyDate ? (o.leaseEnded ? '거주 종료' : '임차 보증금') : o.tenantDeposit ? '보유(임대 중)' : '보유' }));
}
