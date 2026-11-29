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
