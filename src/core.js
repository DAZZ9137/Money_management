// 셀프자산관리 core — 엑셀 파싱·거래 정규화·집계. 브라우저와 Node(검증용) 공용, 외부 라이브러리 없음.

// ───────── ZIP(xlsx) 읽기 ─────────
async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzip(buffer) {
  const u8 = new Uint8Array(buffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('엑셀(xlsx) 파일 형식이 아닙니다.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  const dec = new TextDecoder('utf-8');
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('엑셀 파일이 손상되었습니다.');
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    const lnlen = dv.getUint16(local + 26, true), lelen = dv.getUint16(local + 28, true);
    const start = local + 30 + lnlen + lelen;
    files[name] = { method, data: u8.subarray(start, start + csize) };
    p += 46 + nlen + elen + clen;
  }
  return {
    has: (name) => name in files,
    async text(name) {
      const f = files[name];
      if (!f) return null;
      const raw = f.method === 0 ? f.data : f.method === 8 ? await inflateRaw(f.data) : null;
      if (!raw) throw new Error('지원하지 않는 압축 방식입니다.');
      return dec.decode(raw);
    },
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

export async function readXlsxRows(buffer, sheetIndex = 0) {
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
  if (!sheets.length) return { sheetName: '', rows: [] };
  const sheet = sheets[Math.min(sheetIndex, sheets.length - 1)];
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
  return { sheetName: sheet.name, rows };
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
/** flags: { [txId]: { nonIncome: true } } — 소득이 아닌 입금(보증금 반환 등) */
export function monthlyCashflow(txs, flags = {}) {
  const g = new Map();
  for (const t of txs) {
    if (!g.has(t.month)) g.set(t.month, { month: t.month, income: 0, expense: 0, transfer: 0, nonIncome: 0 });
    const r = g.get(t.month);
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
const inMonth = (month) => (t) => !month || t.month === month;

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
