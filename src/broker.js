// 증권사 거래내역 PDF: 텍스트 줄 복원 → 양식 판별(키움 2종·미래에셋) → 표준 거래 → 분류·실현손익·월별 집계
// 원본 PDF와 상대 계좌번호·고객명은 보관하지 않는다. 계좌는 앞 2자리·뒤 4자리만 남긴 키로 구분한다.

// ───────── PDF → 줄(토큰·좌표) ─────────
const isHangul = (ch) => /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/.test(ch);
/** 여러 단어가 한 덩어리로 나온 텍스트 조각을 단어로 나누고 글자 폭(한글 2, 그 외 1)으로 좌표를 나눠 갖는다 */
function splitItem(s, x0, x1) {
  const parts = s.split(/(\s+)/).filter((p) => p !== '');
  const w = (p) => [...p].reduce((n, ch) => n + (isHangul(ch) ? 2 : 1), 0);
  const total = parts.reduce((n, p) => n + w(p), 0) || 1;
  const unit = (x1 - x0) / total;
  const out = [];
  let x = x0;
  for (const p of parts) {
    const nx = x + w(p) * unit;
    if (p.trim()) out.push({ s: p, x0: x, x1: nx });
    x = nx;
  }
  return out;
}
/** PDF 한 페이지의 텍스트 조각들 → y 순서의 줄 목록 */
export function linesFromItems(items) {
  // 1) 같은 줄에서 거의 붙어 있는 조각(글자 단위로 쪼개 출력하는 PDF)은 한 덩어리로 합친다
  const raw = items.filter((it) => it.s && it.s.trim()).sort((a, b) => a.y - b.y || a.x0 - b.x0);
  const merged = [];
  for (const it of raw) {
    const p = merged.at(-1);
    if (p && Math.abs(p.y - it.y) < 2.5 && it.x0 - p.x1 < 1.2 && it.x0 >= p.x0) { p.s += (it.x0 - p.x1 > 0.6 ? ' ' : '') + it.s; p.x1 = Math.max(p.x1, it.x1); }
    else merged.push({ ...it });
  }
  // 2) 여러 단어가 든 덩어리는 단어로 나눈다
  const toks = [];
  for (const it of merged) toks.push(...splitItem(it.s, it.x0, it.x1).map((t) => ({ ...t, y: it.y })));
  toks.sort((a, b) => a.y - b.y || a.x0 - b.x0);
  const lines = [];
  for (const t of toks) {
    const l = lines.at(-1);
    if (l && Math.abs(l.y - t.y) < 2.5) l.toks.push(t);
    else lines.push({ y: t.y, toks: [t] });
  }
  for (const l of lines) { l.toks.sort((a, b) => a.x0 - b.x0); l.text = l.toks.map((t) => t.s).join(' '); }
  return lines;
}
/** pdf.js로 PDF를 읽어 페이지별 줄 목록을 만든다. 비밀번호가 필요하거나 틀리면 code 'password' */
export async function pdfToLines(buffer, { password, pdfjs, onProgress } = {}) {
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(buffer.slice ? buffer.slice(0) : buffer), password: password || undefined, verbosity: 0, isEvalSupported: false }).promise;
  } catch (e) {
    if (e?.name === 'PasswordException') throw Object.assign(new Error(e.code === 2 ? 'PDF 비밀번호가 맞지 않습니다.' : 'PDF 비밀번호가 필요합니다.'), { code: 'password', wrong: e.code === 2 });
    throw new Error(`PDF를 열지 못했습니다: ${e?.message || e}`);
  }
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = [];
    for (const t of tc.items) {
      if (!t.str || !t.str.trim()) continue;
      const m = pdfjs.Util.transform(vp.transform, t.transform);
      items.push({ s: t.str, x0: m[4], x1: m[4] + t.width, y: m[5] });
    }
    pages.push(linesFromItems(items));
    page.cleanup?.();
    if (onProgress && (i % 20 === 0 || i === doc.numPages)) onProgress(i, doc.numPages);
  }
  await doc.destroy?.();
  return pages;
}

// ───────── 공통 도구 ─────────
const NUM = /^-?[\d,]+(?:\.\d+)?$/;
const isNum = (s) => NUM.test(s);
const toNum = (s) => (s == null || s === '' ? 0 : Number(String(s).replace(/,/g, '')) || 0);
const ymd = (s) => s.replace(/[./]/g, '-').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
/** 계좌 키: 앞 2자리 + 뒤 4자리 (가려진 계좌번호와 원래 번호가 같은 키가 된다) */
export function maskAccount(raw) {
  const c = String(raw || '').replace(/[^0-9*]/g, '');
  if (c.length < 6) return c || '?';
  return `${c.slice(0, 2)}…${c.slice(-4)}`;
}
/** 종목명 정규화: 키움(종목명만)·미래에셋(보통주 접미사) 이름을 같은 키로 */
export const normName = (s) => String(s || '').replace(/\s+/g, '').replace(/보통주$|\(보통주\)$/, '').replace(/^삼성KODEX/, 'KODEX').toUpperCase();
function fnv(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
const BANKISH = /은행|뱅크|금고|우체국|농협|수협|신협|카카오|토스|케이뱅크|BANK/i;
const BROKERISH = /증권|투자증권|금융투자|SECURITIES/i;

export const BROKERS = { kiwoom: '키움증권', mirae: '미래에셋증권', meritz: '메리츠증권' };
export const FORMATS = { kiwoomA: '키움 종합 거래내역 조회', kiwoomB: '키움 잔고 및 거래 명세서', mirae: '미래에셋 거래내역서', meritz: '메리츠 거래내역 증명서' };

/** 1쪽 텍스트로 양식 판별 */
export function detectFormat(pages) {
  const head = (pages[0] || []).slice(0, 40).map((l) => l.text).join('\n') + '\n' + (pages[1] || []).slice(0, 15).map((l) => l.text).join('\n');
  if (/잔고\s*및\s*거래\s*명세서/.test(head)) return 'kiwoomB';
  if (/종합\s*거래내역\s*조회/.test(head)) return 'kiwoomA';
  if (/거래내역서/.test(head) && /(미래에셋|계좌유형|CMARP)/.test(head)) return 'mirae';
  if (/거래내역\s*증명서/.test(head) && /메리츠/.test(head)) return 'meritz';
  return null;
}

// ───────── 거래 분류 ─────────
/**
 * t(유형): BUY·SELL 매매 / SETTLE 결제 기록(중복, 집계 제외) / SWEEP 원화대용(내부, 제외)
 * IN·OUT 입출금(ext 외부·int 내부 이동은 scope) / DIV 배당 / INT 이자 / TAX 세금 출금 / FX 환전
 * IPO_PAY·IPO_REF·IPO_FEE·IPO_IN 공모 / CORP_IN·CORP_OUT 액면병합 등 수량 변동 / OTHER
 */
export function classify(kind, { cp = '', cpOwn = false, broker } = {}) {
  const k = String(kind || '').replace(/\s+/g, '');
  if (/원화대용/.test(k)) return { t: 'SWEEP' };
  if (/^주식매수출금$|^주식매도입금$/.test(k)) return { t: 'SETTLE' };
  if (/^주식매수입고$/.test(k)) return { t: 'BUY' };
  if (/^주식매도출고$/.test(k)) return { t: 'SELL' };
  // 미래에셋 해외 계좌: 해외주식·소수 해외주식 매매는 '…매수입고'·'…매도출고'로 기록된다(대금은 달러 예수금 행이 따로 있다)
  if (/^(소수)?해외(주식)?매수입고$/.test(k)) return { t: 'BUY' };
  if (/^(소수)?해외(주식)?매도출고$/.test(k)) return { t: 'SELL' };
  if (/^(소수)?해외(주식)?대체입고$/.test(k)) return { t: 'CORP_IN' };
  if (/^이벤트입고$/.test(k)) return { t: 'CORP_IN' };            // 이벤트로 받은 무료 주식(원가 0)
  if (/분배금/.test(k) && !/세금|출금/.test(k)) return { t: 'DIV' };  // ETF 분배금·수익분배금은 입금(원금)이 아니라 배당
  if (/환전|외화매수|외화매도/.test(k) && !/주식/.test(k)) return { t: 'FX' };
  if (/공모.*(불입|청약대금)|청약.*대금출금/.test(k)) return { t: 'IPO_PAY' };
  if (/환불/.test(k)) return { t: 'IPO_REF' };
  if (/청약수수료/.test(k)) return { t: 'IPO_FEE' };
  if (/공모주입고/.test(k)) return { t: 'IPO_IN' };
  if (/병합|분할|무상|권리/.test(k) && /입고/.test(k)) return { t: 'CORP_IN' };
  if (/병합|분할|감자|권리/.test(k) && /출고/.test(k)) return { t: 'CORP_OUT' };
  if (/배당/.test(k)) return { t: 'DIV' };
  if (/이용료|이자/.test(k) && /입금/.test(k) && !/세금/.test(k)) return { t: 'INT' };
  if (/예탁금이용료/.test(k) && !/세금|출금/.test(k)) return { t: 'INT' };      // 외화예탁금이용료 등 '입금' 글자가 없는 표기
  if (/세금/.test(k) && /출금/.test(k)) return { t: 'TAX' };
  if (/(매수)$/.test(k) && !/외화/.test(k)) return { t: 'BUY' };
  if (/(매도)$/.test(k) && !/외화/.test(k)) return { t: 'SELL' };
  if (/소액이체인증/.test(k)) return { t: 'OTHER' };
  const isIn = /입금$|입금\(|대체입금|이체입금/.test(k) || /입금/.test(k);
  const isOut = /출금|송금/.test(k);
  if (isIn || isOut) {
    let scope = 'ext', why = '';
    if (/계좌대체/.test(k)) { scope = 'int'; why = '같은 증권사 본인 계좌'; }
    else if (cp && BROKERISH.test(cp)) { scope = cpOwn ? 'int' : 'ext'; why = cpOwn ? `${cp} 본인 계좌` : `${cp}`; }
    else if (cp && BANKISH.test(cp)) { scope = 'ext'; why = `${cp}${cpOwn ? ' 본인 계좌' : ''}`; }
    else if (!cp) { scope = 'ext'; why = '출처 정보 없음(외부로 가정)'; }
    else why = cp;
    return { t: isOut && !isIn ? 'OUT' : 'IN', scope, why, guess: !cp };
  }
  return { t: 'OTHER' };
}

// ───────── 양식별 파서 ─────────
/** 결과: { format, broker, acct, holder?, from, to, rows[], holdings?, cash?, notes[] } */
export function parseBrokerPdf(pages) {
  const format = detectFormat(pages);
  if (!format) {
    const sample = (pages[0] || []).slice(0, 8).map((l) => l.text).join(' / ');
    throw Object.assign(new Error('지원하지 않는 증권사 PDF 양식입니다.'), { code: 'format', sample });
  }
  const r = format === 'kiwoomB' ? parseKiwoomB(pages) : format === 'kiwoomA' ? parseKiwoomA(pages) : format === 'meritz' ? parseMeritz(pages) : parseMirae(pages);
  r.format = format;
  r.acctKey = `${r.broker}:${r.acct}`;
  r.rows.forEach((x, i) => {
    x.seq = i;
    x.acct = r.acctKey;
    const c = classify(x.k, { cp: x.cp, cpOwn: x.cpOwn, broker: r.broker });
    Object.assign(x, c);
    x.id = fnv(`${r.acctKey}|${x.d}|${x.k}|${x.n || ''}|${x.q}|${x.a}|${x.fa || 0}|${x.bal ?? ''}|${i}`);
  });
  r.check = checkFile(r);
  return r;
}

function periodFrom(text) {
  const m = /(\d{4}[./]?\d{2}[./]?\d{2})\s*~\s*(\d{4}[./]?\d{2}[./]?\d{2})/.exec(text);
  return m ? { from: ymd(m[1]), to: ymd(m[2]) } : {};
}

/** 키움 잔고 및 거래 명세서 (2줄 1건, 예수금·보유 종목 섹션 포함) */
function parseKiwoomB(pages) {
  const rows = [], holdings = [], fx = [];
  let acct = '', period = {}, cash = null, section = '', holdTotal = null;
  for (const page of pages) {
    for (let i = 0; i < page.length; i++) {
      const L = page[i], t = L.text;
      if (!acct) { const m = /계좌번호\s*:?\s*([0-9*]{2,}[-0-9*]+)/.exec(t); if (m) acct = maskAccount(m[1]); }
      if (!period.from) { const p = periodFrom(t); if (p.from) period = p; }
      if (/^■/.test(t)) { section = t.replace(/^■\s*/, '').split(/\s{2,}|※/)[0].trim(); continue; }
      if (section.startsWith('예수금 현황') && cash == null) { const m = /^예수금\s+(-?[\d,]+)/.exec(t); if (m) cash = toNum(m[1]); }
      if (section.startsWith('외화 예수금')) { const m = /^([A-Z]{3})\s+(-?[\d,.]+)\s+(-?[\d,.]+)\s+([\d,.]+)\s+(-?[\d,]+)$/.exec(t); if (m) fx.push({ cur: m[1], amount: toNum(m[2]), rate: toNum(m[4]), krw: toNum(m[5]) }); }
      if (section.startsWith('유가증권 잔고')) {
        if (/^평가금액합계/.test(t)) { holdTotal = toNum(t.split(/\s+/).pop()); continue; }
        const tk = t.split(/\s+/);
        if (tk.length >= 4 && /상장|코스닥|코넥스|미국|해외|ETF|ETN|수익증권|채권|K-OTC|홍콩|일본|중국|베트남|ELS|RP/.test(tk[0]) && isNum(tk.at(-1))) {
          const firstNum = tk.findIndex((x, j) => j > 0 && isNum(x));
          if (firstNum > 1) holdings.push({ market: tk[0], name: tk.slice(1, firstNum).join(' '), qty: toNum(tk[firstNum]), value: toNum(tk.at(-1)) });
        }
        continue;
      }
      if (!section.startsWith('거래내역')) continue;
      const m1 = /^(\d{4}\/\d{2}\/\d{2})(?:\s+(.*?))?\s+(-?[\d,.]+)\s+(-?[\d,.]+)\s+(-?[\d,.]+)\s+(-?[\d,.]+)\s+(-?[\d,.]+)$/.exec(t);
      if (!m1) continue;
      const n2 = page[i + 1];
      const m2 = n2 && /^([A-Z]{3})\s+(.+?)\s+(-?[\d,.]+)\s+(-?[\d,.]+)\s+(-?[\d,.]+)\s+(-?[\d,.]+)\s+(-?[\d,.]+)$/.exec(n2.text);
      if (!m2) continue;
      i++;
      const [, d, name, q, a, f, , bal] = m1;
      const [, cur, kind, price, fa, tax, inc, fbal] = m2;
      rows.push({ d: ymd(d), k: kind.trim(), n: (name || '').trim(), q: toNum(q), p: toNum(price), a: toNum(a), f: toNum(f), x: toNum(tax), it: toNum(inc), bal: toNum(bal), cur, fa: toNum(fa), fbal: toNum(fbal) });
    }
  }
  // 명세서 '예수금'은 발급 시점 값. 거래내역의 마지막 예수금과 비교용으로 함께 둔다.
  return { broker: 'kiwoom', acct, ...period, rows, holdings, holdTotal, cash, fx, notes: [] };
}

/** 키움 종합 거래내역 조회 (5줄 1건) */
function parseKiwoomA(pages) {
  const rows = [];
  let acct = '', period = {}, holder = '';
  for (const page of pages) {
    for (let i = 0; i < page.length; i++) {
      const t = page[i].text;
      if (!acct) { const m = /계좌번호\s*:?\s*([\d-]{6,})/.exec(t); if (m) { acct = maskAccount(m[1]); } }
      if (!period.from) { const p = periodFrom(t); if (p.from) period = p; }
      if (!/^\d{4}\/\d{2}\/\d{2}\s+\d+\s+\S/.test(t)) continue;
      const block = [t];
      for (let j = i + 1; j < page.length && block.length < 5; j++) {
        if (/^\d{4}\/\d{2}\/\d{2}\s+\d+\s+\S/.test(page[j].text)) break;
        block.push(page[j].text);
      }
      if (block.length < 4) continue;
      const tok = (s) => s.split(/\s+/);
      const right = (arr, n) => { const nums = []; for (let j = arr.length - 1; j >= 0 && nums.length < n; j--) { if (!isNum(arr[j])) break; nums.unshift(arr[j]); } return nums; };
      const t1 = tok(block[0]);
      const r1 = right(t1, 5); // 정산금액, 대출금상환, 거래금액(외), 정산금액(외), 예수금잔고
      const kind = t1[2];
      const t2 = tok(block[1]);
      const r2 = right(t2, 6); // 거래금액, 거래및농특세, 상환차금, 거래세(외), 연체합, 외화예수금잔고
      const cur = t2[0];
      const name = t2.slice(2, t2.length - r2.length).join(' ');
      const t3 = tok(block[2]);
      const io = t3[1] || '';
      const code = t3.slice(2).find((x) => !isNum(x) && /^[A-Z][A-Z0-9.]{2,11}$/.test(x)) || null;
      const r3 = right(t3, 6); // 수량, 수수료, 이자, 수수료(외), 연체합(외), 유가금잔
      const t4 = tok(block[3]).filter((x) => !/^\d{4}\/\d{2}\/\d{2}$/.test(x));
      const r4 = right(t4, 4); // 단가, 소득세, 미수, 변제합
      const settle = toNum(r1[0]);
      const sign = /출금|매수/.test(io) ? -1 : /입금|매도/.test(io) ? 1 : 0;
      rows.push({ d: ymd(t1[0]), k: kind, n: name, c: code, q: toNum(r3[0]), p: toNum(r4[0]), a: toNum(r2[0]), f: toNum(r3[1]), x: toNum(r2[1]), it: toNum(r4[1]),
        net: sign * settle, bal: toNum(r1[4]), cur, fa: toNum(r1[2]), io });
    }
  }
  return { broker: 'kiwoom', acct, holder, ...period, rows, notes: [] };
}

/** 미래에셋 거래내역서 (3줄 1건, 좌표로 열 판정). 매매 기록(입고·출고)과 결제 기록(출금·입금)이 같은 금액으로 이중 기록된다. */
function parseMirae(pages) {
  const rows = [];
  let acct = '', period = {}, holder = '';
  const B1 = [['f', 380, 440], ['a', 441, 505], ['bal', 506, 565], ['fa', 566, 620], ['fbal', 621, 680], ['misu', 681, 740], ['misuNew', 741, 820]];
  const B2 = [['q', 120, 180], ['p', 181, 243], ['x', 380, 440], ['cash', 441, 505], ['hold', 506, 565], ['fcash', 566, 620], ['fhold', 621, 680], ['cur', 681, 740]];
  const col = (x1, B) => { for (const [k, lo, hi] of B) if (x1 >= lo && x1 <= hi) return k; return null; };
  const DATE = /^20\d\d\/\d\d\/\d\d$/, TIME = /^\d\d:\d\d:\d\d$/;
  for (const page of pages) {
    for (let i = 0; i < page.length; i++) {
      const L = page[i];
      if (!acct && /^계좌번호/.test(L.text) && /\d{3}.*\d{4}/.test(L.toks[1]?.s || '')) acct = maskAccount(L.toks[1].s);
      if (!holder) { const k = L.toks.findIndex((t) => t.s === '고객명'); if (k >= 0 && L.toks[k + 1]) holder = L.toks[k + 1].s; }
      if (!period.from && /^계좌번호/.test(L.text)) { const m = /(\d{8})\s*~\s*(\d{8})/.exec(L.text); if (m) period = { from: ymd(m[1]), to: ymd(m[2]) }; }
      const first = L.toks[0];
      if (!first || !DATE.test(first.s) || first.x0 > 40) continue;
      const rec = { d: ymd(first.s), k: '', n: '', c: null };
      const kindParts = [];
      for (const t of L.toks.slice(1)) {
        if (t.x0 < 230 && !isNum(t.s)) { kindParts.push(t.s); continue; }
        if (t.x0 >= 230 && t.x1 < 335 && !isNum(t.s)) { rec.c = t.s; continue; }
        const c = col(t.x1, B1);
        if (c && isNum(t.s)) rec[c] = toNum(t.s);
      }
      rec.k = kindParts.join('');
      const nm = [];
      let j = i + 1;
      for (; j < page.length; j++) {
        const R = page[j];
        const f = R.toks[0];
        if (f && DATE.test(f.s) && f.x0 < 40) break;
        if (/고객님|계좌정보|^거래내역|^거래일자|^거래번호|^상대금융기관/.test(R.text)) break;
        if (R.toks.some((t) => TIME.test(t.s))) {
          const parts = R.toks.filter((t) => t.x0 < 400 && !TIME.test(t.s)).map((t) => t.s);
          if (parts.length) {
            rec.cp = parts[0];
            rec.cpOwn = !!holder && parts.slice(1).some((p) => p === holder);
          }
          j++;
          break;
        }
        const isLine2 = f && f.x1 < 75 && /^\d+$/.test(f.s);
        for (const t of R.toks) {
          if (!isNum(t.s) && t.x0 > 228 && t.x0 < 385) { nm.push(t.s); continue; }
          if (!isLine2) continue;
          const c = col(t.x1, B2);
          if (c === 'cur' && /^[A-Z]{3}$/.test(t.s)) rec.cur = t.s;
          else if (c && c !== 'cur' && isNum(t.s)) rec[c] = toNum(t.s);
        }
      }
      i = j - 1;
      rec.n = nm.join(' ');
      rec.cur ||= 'KRW';
      for (const k of ['q', 'p', 'a', 'f', 'x']) rec[k] ||= 0;
      rows.push(rec);
    }
  }
  return { broker: 'mirae', acct, holder, ...period, rows, notes: [] };
}

/**
 * 메리츠증권 거래내역 증명서 (2줄 1건, 가로 A4). 열은 오른쪽 끝 좌표(x1)로 판정한다.
 * 1줄: 거래일자·NO·적요·상대계좌 | 수량·수수료·이자·거래금액·융자·예수금잔고·원금·통화
 * 2줄: 처리지점·원거래NO·종목코드·종목명 | 단가·제세금·신용이자·반영금액·유가증권잔고·외화예수금잔고
 * 해외주식은 '매수대금'(금액 행)을 매매로, '매수'(수량 행)를 결제 기록으로 보고 한쪽만 센다. 슈퍼365 RP는 예수금 이동이라 집계에서 뺀다.
 */
function parseMeritz(pages) {
  const rows = [];
  let acct = '', holder = '', period = {}, rpKrw = 0, rpInterest = 0;
  const A1 = [['q', 278, 312], ['f', 316, 346], ['it', 352, 380], ['a', 381, 442], ['loan', 446, 482], ['bal', 583, 640], ['princ', 642, 690], ['days', 745, 778]];
  const A2 = [['p', 262, 312], ['x', 316, 346], ['cit', 352, 380], ['net', 381, 442], ['hold', 590, 640], ['fcash', 776, 830]];
  const col = (x1, B) => { for (const [k, lo, hi] of B) if (x1 >= lo && x1 <= hi) return k; return null; };
  const DATE = /^20\d\d\.\d\d\.\d\d$/, ACCT = /^\d{3,}-\d+-\d+$/;
  for (const page of pages) {
    for (let i = 0; i < page.length; i++) {
      const L = page[i];
      const flat = L.text.replace(/\s+/g, '');
      if (!acct && /계좌번호/.test(flat)) { const t = L.toks.find((x) => ACCT.test(x.s)); if (t) acct = maskAccount(t.s); }
      if (!holder && /^계좌번호/.test(flat)) { const h = L.toks.find((x) => /^\/[가-힣A-Za-z]+$/.test(x.s)); if (h) holder = h.s.slice(1); }
      if (!period.from) { const m = /(\d{4}\.\d{2}\.\d{2})\s*~\s*(\d{4}\.\d{2}\.\d{2})/.exec(L.text); if (m) period = { from: ymd(m[1]), to: ymd(m[2]) }; }
      const first = L.toks[0];
      if (!first || !DATE.test(first.s) || first.x0 > 60) continue;
      const R = page[i + 1];
      if (!R) continue;
      const rec = { cur: 'KRW' };
      const kindParts = [];
      let cp = '';
      for (const t of L.toks.slice(1)) {
        if (t.x0 < 168 && !isNum(t.s)) { if (t.x0 > 95) kindParts.push(t.s); continue; }
        if (t.x0 >= 168 && t.x1 < 262 && !isNum(t.s)) { cp += (cp ? ' ' : '') + t.s; continue; }
        if (/^[A-Z]{3}$/.test(t.s) && t.x0 > 775) { rec.cur = t.s; continue; }
        if (!isNum(t.s)) continue;
        const c = col(t.x1, A1);
        if (c) rec[c] = toNum(t.s);
      }
      let code = null;
      const nm = [];
      for (const t of R.toks) {
        if (!isNum(t.s) && t.x0 >= 112 && t.x0 < 160 && !code) { code = t.s; continue; }
        if (!isNum(t.s) && t.x0 >= 165 && t.x0 < 262) { nm.push(t.s); continue; }
        if (!isNum(t.s)) continue;
        const c = col(t.x1, A2);
        if (c) rec['L2' + c] = toNum(t.s);
      }
      const kind0 = kindParts.join('');
      const base = kind0.replace(/\(소수점\)|\(자체\)/g, '');
      const fx = rec.cur !== 'KRW';
      const o = { d: ymd(first.s), n: nm.join(' '), c: code, cur: rec.cur, q: 0, p: 0, a: 0, f: 0, x: 0, fa: 0, bal: null };
      if (cp) { const parts = cp.split('/'); o.cp = parts[0]; o.cpOwn = !!holder && parts.length > 1 && parts[parts.length - 1] === holder; }
      if (/^슈퍼365-(USD)?RP(매수|매도)$/.test(base)) {
        o.k = `슈퍼365 RP ${/매수/.test(base) ? '매수' : '매도'}(원화대용)`;
        o.a = rec.a || 0; o.n = ''; o.c = null;
        if (!/USD/.test(base)) { if (rec.L2hold != null) rpKrw = rec.L2hold; rpInterest += rec.it || 0; }
      } else if (/^해외주식(매수|매도)대금$/.test(base)) {
        o.k = base.replace('대금', ''); o.q = rec.q || 0; o.p = rec.L2p || 0; o.fa = rec.a || 0; o.f = rec.f || 0;
      } else if (/^해외주식(매수|매도)$/.test(base)) {
        o.k = base === '해외주식매수' ? '주식매수출금' : '주식매도입금'; o.q = rec.q || 0; o.p = rec.L2p || 0; o._amt = rec.a || 0; // 매매대금 행이 없는 날은 이 행이 거래의 유일한 기록이다(아래에서 매매로 복원)
      } else if (/^주식(매수|매도)$/.test(base)) {
        o.k = base; o.q = rec.q || 0; o.p = rec.L2p || 0; o.a = rec.a || 0; o.f = rec.f || 0; o.x = rec.L2x || 0;
      } else if (/^배당금(입금)?$/.test(base)) {
        o.k = '배당금입금'; o.q = rec.q || 0;
        if (fx) o.fa = rec.L2net ?? rec.a ?? 0; else { o.a = rec.a || 0; o.x = rec.L2x || 0; }
      } else if (/^예탁금이용료$/.test(base)) {
        o.k = '예탁금이용료입금'; o.a = rec.a || 0; o.x = rec.L2x || 0;
      } else if (/(분할|병합|무상|권리)/.test(base) && /(입고|출고)/.test(base)) {
        o.k = base; o.q = rec.q || 0;
      } else if (/환전/.test(base)) {
        o.k = base; o.a = rec.a || 0; o.fa = rec.L2net ?? 0;
      } else { o.k = base; o.a = rec.a || 0; o.q = rec.q || 0; }
      if (!fx && rec.bal != null) o.bal = rec.bal + rpKrw; // 예수금 + RP 원금(슈퍼365는 남는 돈을 RP로 굴림). 외화 행은 예수금 칸이 비어 있어 잔액으로 쓰지 않는다
      rows.push(o);
      i += 1;
    }
  }
  // 메리츠는 날에 따라 '해외주식 매수/매도대금' 행 없이 '해외주식 매수/매도' 한 줄(수량·단가·외화금액)만 남긴다 → 같은 날·같은 종목·같은 방향의 매매 행이 모자란 만큼 결제 행으로 매매를 복원한다
  const tradeQ = new Map();
  for (const x of rows) if (/^해외주식(매수|매도)$/.test(x.k)) { const g = `${x.d}|${x.k}|${tickerBase(x.c)}`; tradeQ.set(g, (tradeQ.get(g) || 0) + x.q); }
  let restored = 0;
  const out = [];
  for (const x of rows) {
    if (x._amt != null) {
      const side = x.k === '주식매수출금' ? '매수' : '매도', k = `해외주식${side}`, g = `${x.d}|${k}|${tickerBase(x.c)}`;
      const rem = tradeQ.get(g) || 0;
      if (x.cur !== 'KRW' && x.q > 0 && x._amt > 0) {
        if (rem >= x.q - 1e-9) tradeQ.set(g, rem - x.q);
        else { out.push({ d: x.d, n: x.n, c: x.c, cur: x.cur, q: x.q, p: x.p, a: 0, f: 0, x: 0, fa: x._amt, bal: null, k }); restored++; }
      }
      delete x._amt;
    }
    out.push(x);
  }
  rows.length = 0; rows.push(...out);
  const notes = [];
  if (restored) notes.push(`해외 거래 ${restored}건은 매매대금 행 없이 결제 행만 있어, 결제 행의 수량·금액으로 매매를 복원했습니다.`);
  const rp = rows.filter((x) => /RP/.test(x.k)).length;
  if (rp) notes.push(`슈퍼365 RP 자동 매수·매도 ${rp}건은 예수금 이동이라 집계에서 제외했고, 예수금 잔액에는 RP 원금을 더했습니다(RP 이자 ${nfWon(rpInterest)}원은 반영하지 않음).`);
  return { broker: 'meritz', acct, holder, ...period, rows, notes };
}
/** 해외 종목코드의 거래소 접미사(.OQ·.N·.NY·.AX 등)를 뗀 기본 티커 — 같은 종목이 상장 시장을 옮겨도 하나로 본다 */
export const tickerBase = (c) => String(c || '').replace(/\.[A-Z]{1,3}$/, '');
const nfWon = (n) => Math.round(n || 0).toLocaleString('ko-KR');

// ───────── 파일 단위 검증 ─────────
/** 이 파일 안에서 확인 가능한 정합성: 결제 기록 = 매매 기록(미래에셋), 예수금 흐름(일 단위), 보유 수량(키움 명세서는 저장소 전체로 따로 확인) */
function checkFile(r) {
  const out = { settle: null, cash: null };
  if (r.format === 'mirae') {
    const day = new Map();
    const g = (d) => { if (!day.has(d)) day.set(d, { bi: 0, bo: 0, so: 0, si: 0, sf: 0, sif: 0, st: 0, sit: 0 }); return day.get(d); };
    for (const x of r.rows) {
      if (x.k === '주식매수입고') g(x.d).bi += x.a;
      if (x.k === '주식매수출금') g(x.d).bo += x.a;
      if (x.k === '주식매도출고') { const o = g(x.d); o.so += x.a; o.sf += x.f; o.st += x.x; }
      if (x.k === '주식매도입금') { const o = g(x.d); o.si += x.a; o.sif += x.f; o.sit += x.x; }
    }
    const bad = [...day].filter(([, o]) => Math.abs(o.bi - o.bo) > 1 || Math.abs(o.so - o.si) > 1 || Math.abs(o.sf - o.sif) > 1 || Math.abs(o.st - o.sit) > 1).map(([d]) => d);
    out.settle = { days: day.size, bad };
  }
  // 예수금 흐름: 하루 마지막 잔액 = 전날 마지막 잔액 + 그날 현금 증감
  const cashOf = (x) => {
    if (r.format === 'kiwoomA') return x.net || 0;
    if (r.format === 'mirae') {
      if (x.t === 'BUY' || x.t === 'SELL' || x.t === 'CORP_IN' || x.t === 'CORP_OUT' || x.t === 'IPO_IN') return 0;
      const v = x.cash || 0;
      return /출금|송금/.test(x.k) ? -v : v;
    }
    // 키움 명세서 (외화 행은 원화 금액이 있을 때만: 세금 납부용 외화매도 등)
    if (x.t === 'FX') return /매도/.test(x.k) ? x.a : -x.a;
    if (x.cur !== 'KRW') return 0;
    if (x.t === 'BUY') return -(x.a + x.f);
    if (x.t === 'SELL') return x.a - x.f - x.x - x.it;
    if (x.t === 'DIV' || x.t === 'INT') return x.a - x.x - x.it;
    if (/출금|송금/.test(x.k) || x.t === 'OUT' || x.t === 'TAX' || x.t === 'IPO_PAY' || x.t === 'IPO_FEE') return -x.a;
    if (/입금|매도/.test(x.k)) return x.a;
    return 0;
  };
  if (r.format === 'kiwoomA' || r.format === 'meritz') return out; // 공모 청약·RP 자동 매매로 예수금이 따로 움직이는 양식은 흐름 대조를 생략
  const days = [];
  for (const x of r.rows) {
    const last = days.at(-1);
    if (!last || last.d !== x.d) days.push({ d: x.d, flow: 0, bal: null });
    const o = days.at(-1);
    o.flow += cashOf(x);
    if (x.bal != null) o.bal = x.bal;
  }
  let prev = null; const bad = [];
  for (const o of days) {
    if (o.bal == null) { if (prev != null) prev += o.flow; continue; }
    if (prev != null && Math.abs(prev + o.flow - o.bal) > 1) bad.push({ d: o.d, expect: Math.round(prev + o.flow), actual: o.bal });
    prev = o.bal;
  }
  out.cash = { days: days.length, bad, last: prev };
  return out;
}

/** 파일 요약(미리보기용) */
export function summarizeFile(r) {
  const by = {};
  for (const x of r.rows) by[x.t] = (by[x.t] || 0) + 1;
  const ext = r.rows.filter((x) => (x.t === 'IN' || x.t === 'OUT') && x.scope === 'ext');
  return {
    count: r.rows.length, by,
    trades: (by.BUY || 0) + (by.SELL || 0),
    excluded: (by.SETTLE || 0) + (by.SWEEP || 0),
    extIn: ext.filter((x) => x.t === 'IN').reduce((s, x) => s + x.a, 0),
    extOut: ext.filter((x) => x.t === 'OUT').reduce((s, x) => s + x.a, 0),
    guess: r.rows.filter((x) => x.guess).length,
  };
}

/** 저장용 행: 필요한 필드만, 상대방은 기관명만 */
export function storeRow(x) {
  const o = { id: x.id, acct: x.acct, d: x.d, seq: x.seq, k: x.k, t: x.t };
  for (const k of ['n', 'c', 'q', 'p', 'a', 'f', 'x', 'it', 'net', 'cur', 'fa', 'bal', 'cash', 'cp', 'scope', 'why', 'guess']) if (x[k] != null && x[k] !== '' && x[k] !== 0 && x[k] !== false) o[k] = x[k];
  if (o.cur === 'KRW') delete o.cur;
  return o;
}

/** 저장소에 반영: 같은 계좌의 파일 기간 안 기존 행은 새 파일 내용으로 바꾼다 */
export function mergeBrokerRows(existing, file) {
  const from = file.from || file.rows[0]?.d, to = file.to || file.rows.at(-1)?.d;
  const keep = existing.filter((x) => x.acct !== file.acctKey || x.d < from || x.d > to);
  const replaced = existing.length - keep.length;
  const rows = [...keep, ...file.rows.map(storeRow)].sort((a, b) => a.acct.localeCompare(b.acct) || a.d.localeCompare(b.d) || a.seq - b.seq);
  return { rows, replaced, added: file.rows.length };
}

// ───────── 실현손익·월별 집계 ─────────
const emptyAgg = () => ({ buy: 0, sell: 0, realized: 0, fee: 0, tax: 0, div: 0, int: 0, wht: 0, inExt: 0, outExt: 0, inInt: 0, outInt: 0, trades: 0, uncovered: 0, fx: {} });
const addFx = (o, cur, k, v) => { (o.fx[cur] ||= { realized: 0, div: 0, buy: 0, sell: 0 })[k] += v; };
/**
 * 이동평균 원가로 실현손익 계산. 같은 날은 입고·매수를 먼저, 매도를 나중에 반영(단타).
 * flags[id] = 'ext'|'int'|'skip' 로 입출금 분류를 바꿀 수 있다.
 * 반환: { accts: {acct: {months, positions, stocks, uncovered[], first, last}}, months, years }
 */
export function analyzeBroker(rows, { flags = {}, opening = {}, trace = null } = {}) {
  const accts = {};
  const byAcct = new Map();
  for (const r of rows) {
    const x = { ...r, q: r.q || 0, p: r.p || 0, a: r.a || 0, f: r.f || 0, x: r.x || 0, it: r.it || 0, fa: r.fa || 0, cur: r.cur || 'KRW', n: r.n || '', seq: r.seq || 0 };
    if (!byAcct.has(x.acct)) byAcct.set(x.acct, []);
    byAcct.get(x.acct).push(x);
  }
  const allMonths = {};
  for (const [acct, list] of byAcct) {
    list.sort((a, b) => a.d.localeCompare(b.d) || a.seq - b.seq);
    const pos = new Map(); // key → {name, code, qty, cost, cur}
    const codeOf = new Map(); // normName → code
    const months = {}, stocks = new Map(), uncovered = [];
    const ipo = new Map(); // code|name → 불입−환불+수수료
    const keyOf = (x) => {
      const nn = normName(x.n);
      if (x.c) { const c = x.cur && x.cur !== 'KRW' ? tickerBase(x.c) : x.c; if (nn) codeOf.set(nn, c); return c; }
      return codeOf.get(nn) || nn;
    };
    for (const o of opening[acct] || []) pos.set(normName(o.name), { name: o.name, qty: o.qty, cost: o.cost, cur: o.cur || 'KRW' });
    const M = (d) => (months[d.slice(0, 7)] ||= emptyAgg());
    const P = (x) => { const k = keyOf(x); if (!pos.has(k)) pos.set(k, { name: x.n, code: x.c || null, qty: 0, cost: 0, cur: x.cur || 'KRW' }); const p = pos.get(k); if (x.n && (!p.name || p.name.length > x.n.length)) p.name = x.n; return p; };
    const S = (x) => { const k = keyOf(x); if (!stocks.has(k)) stocks.set(k, { name: x.n, realized: 0, sells: 0, buys: 0, cur: x.cur || 'KRW', byYear: {}, byMonth: {} }); return stocks.get(k); };
    const days = [];
    for (const x of list) { if (!days.length || days.at(-1)[0].d !== x.d) days.push([]); days.at(-1).push(x); }
    for (const day of days) {
      const m = M(day[0].d);
      // 1) 수량만 바뀌는 입출고·공모 입고 2) 매수 3) 매도 4) 현금 흐름
      for (const x of day) {
        if (x.t === 'CORP_OUT') { const p = P(x); p.qty -= x.q || 0; }
        if (x.t === 'CORP_IN') { const p = P(x); if (!(p.qty > 1e-9)) p.openD ||= x.d; p.qty += x.q || 0; }
        if (x.t === 'IPO_PAY') ipo.set(x.c || normName(x.n), (ipo.get(x.c || normName(x.n)) || 0) + x.a);
        if (x.t === 'IPO_REF') ipo.set(x.c || normName(x.n), (ipo.get(x.c || normName(x.n)) || 0) - x.a);
        if (x.t === 'IPO_FEE') ipo.set(x.c || normName(x.n), (ipo.get(x.c || normName(x.n)) || 0) + x.a);
        if (x.t === 'IPO_IN') { const p = P(x); if (!(p.qty > 1e-9)) p.openD = x.d; const c = ipo.get(x.c || normName(x.n)); p.qty += x.q || 0; if (c > 0) { p.cost += c; ipo.delete(x.c || normName(x.n)); } else p.noCost = true; }
      }
      for (const x of day) {
        if (x.t !== 'BUY') continue;
        const fxTrade = x.cur && x.cur !== 'KRW';
        const amt = fxTrade ? x.fa : x.a;
        const p = P(x); if (!(p.qty > 1e-9)) p.openD = x.d; p.qty += x.q; p.cost += amt + (fxTrade ? 0 : x.f);
        S(x).buys += amt;
        if (fxTrade) addFx(m, x.cur, 'buy', amt); else { m.buy += x.a; m.fee += x.f; }
        m.trades++;
      }
      for (const x of day) {
        if (x.t !== 'SELL') continue;
        const fxTrade = x.cur && x.cur !== 'KRW';
        const p = P(x), q = x.q || 0;
        const proceeds = fxTrade ? x.fa : x.a - x.f - x.x - (x.it || 0);
        const cov = Math.min(q, Math.max(0, p.qty));
        const avg = p.qty > 0 ? p.cost / p.qty : 0;
        const realized = q ? (proceeds * cov) / q - avg * cov : 0;
        if (cov < q - 1e-9) { const miss = q - cov; uncovered.push({ d: x.d, name: x.n, qty: miss, proceeds: Math.round((proceeds * miss) / q), cur: x.cur || 'KRW' }); m.uncovered += (proceeds * miss) / q; }
        p.cost -= avg * cov; p.qty -= cov;
        if (p.qty < 1e-9) { p.qty = 0; p.cost = 0; }
        if (trace && cov > 0) trace.push({ acct, d: x.d, name: p.name || x.n, code: p.code || x.c || null, cur: x.cur || 'KRW', q: cov, proceeds: (proceeds * cov) / q, avg, realized, left: p.qty, openD: p.openD || null });
        const s = S(x); s.realized += realized; s.sells += fxTrade ? x.fa : x.a;
        const yy = x.d.slice(0, 4), mm7 = x.d.slice(0, 7); s.byYear[yy] = (s.byYear[yy] || 0) + realized; s.byMonth[mm7] = (s.byMonth[mm7] || 0) + realized;
        if (fxTrade) { addFx(m, x.cur, 'sell', x.fa); addFx(m, x.cur, 'realized', realized); }
        else { m.sell += x.a; m.fee += x.f; m.tax += x.x + (x.it || 0); m.realized += realized; }
        m.trades++;
      }
      for (const x of day) {
        const fl = flags[x.id];
        if (fl === 'skip') continue;
        if (x.t === 'DIV' || x.t === 'INT') {
          if (x.cur && x.cur !== 'KRW' && !x.a) { if (x.t === 'DIV') addFx(m, x.cur, 'div', x.fa || 0); continue; }
          const net = x.a - (x.x || 0) - (x.it || 0);
          m[x.t === 'DIV' ? 'div' : 'int'] += net; m.wht += (x.x || 0) + (x.it || 0);
        }
        if (x.t === 'TAX') m.wht += x.a;
        if (x.t === 'IN' || x.t === 'OUT') {
          const scope = fl === 'ext' || fl === 'int' ? fl : x.scope;
          const key = (x.t === 'IN' ? 'in' : 'out') + (scope === 'int' ? 'Int' : 'Ext');
          m[key] += x.a;
        }
      }
    }
    for (const [mm, a] of Object.entries(months)) {
      const t = (allMonths[mm] ||= emptyAgg());
      for (const k of Object.keys(a)) if (k !== 'fx') t[k] += a[k];
      for (const [cur, o] of Object.entries(a.fx)) for (const [k, v] of Object.entries(o)) addFx(t, cur, k, v);
    }
    accts[acct] = {
      months, uncovered,
      positions: [...pos.entries()].filter(([, p]) => p.qty > 1e-9).map(([key, p]) => ({ key, ...p, avg: p.qty ? p.cost / p.qty : 0 })).sort((a, b) => b.cost - a.cost),
      stocks: [...stocks.entries()].map(([key, s]) => ({ key, ...s })).sort((a, b) => b.realized - a.realized),
      first: list[0]?.d, last: list.at(-1)?.d,
      lastCash: [...list].reverse().find((x) => x.bal != null)?.bal ?? null,
    };
  }
  const years = {};
  for (const [mm, a] of Object.entries(allMonths)) {
    const y = (years[mm.slice(0, 4)] ||= emptyAgg());
    for (const k of Object.keys(a)) if (k !== 'fx') y[k] += a[k];
    for (const [cur, o] of Object.entries(a.fx)) for (const [k, v] of Object.entries(o)) addFx(y, cur, k, v);
  }
  return { accts, months: allMonths, years };
}

/** 키움 명세서 보유 종목과 거래로 계산한 보유 수량 비교 */
export function holdingsCheck(statementHoldings, positions) {
  const calc = new Map(positions.map((p) => [normName(p.name), p.qty]));
  const ok = [], diff = [], prior = [];
  for (const h of statementHoldings || []) {
    const q = calc.get(normName(h.name)) || 0;
    if (Math.abs(q - h.qty) < 1e-6) ok.push(h.name);
    else if (!q && /미국|해외|홍콩|일본|중국/.test(h.market)) prior.push({ name: h.name, qty: h.qty, value: h.value });
    else diff.push({ name: h.name, stmt: h.qty, calc: q });
  }
  const stmtNames = new Set((statementHoldings || []).map((h) => normName(h.name)));
  for (const p of positions) if (!stmtNames.has(normName(p.name)) && (!p.cur || p.cur === 'KRW')) diff.push({ name: p.name, stmt: 0, calc: p.qty });
  return { ok: ok.length, diff, prior };
}
