// 편한가계부(Money Manager) 백업(.mmbak = SQLite 파일) 읽기 — 읽기 전용 최소 SQLite 파서, 외부 라이브러리 없음.
import { hashId } from './core.js';

/** SQLite 파일에서 테이블을 읽는다. 반환: { tables: [이름], read(이름) → 행 객체 배열 } */
export function readSqlite(buffer) {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const head = new TextDecoder('latin1').decode(u8.subarray(0, 15));
  if (head !== 'SQLite format 3') throw new Error('편한가계부 백업(SQLite) 파일이 아닙니다.');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let pageSize = dv.getUint16(16);
  if (pageSize === 1) pageSize = 65536;
  const usable = pageSize - u8[20];
  const encoding = dv.getUint32(56);
  const dec = new TextDecoder(encoding === 2 ? 'utf-16le' : encoding === 3 ? 'utf-16be' : 'utf-8');

  const varint = (p) => {
    let v = 0;
    for (let i = 0; i < 8; i++) { const b = u8[p + i]; v = v * 128 + (b & 0x7f); if (b < 0x80) return [v, p + i + 1]; }
    return [v * 256 + u8[p + 8], p + 9];
  };
  const pageOff = (n) => (n - 1) * pageSize;

  function payload(p, total) {
    const X = usable - 35;
    if (total <= X) return u8.subarray(p, p + total);
    const M = Math.floor(((usable - 12) * 32) / 255) - 23;
    const K = M + ((total - M) % (usable - 4));
    const local = K <= X ? K : M;
    const out = new Uint8Array(total);
    out.set(u8.subarray(p, p + local), 0);
    let got = local, next = dv.getUint32(p + local);
    while (next && got < total) {
      const o = pageOff(next);
      const n = Math.min(usable - 4, total - got);
      out.set(u8.subarray(o + 4, o + 4 + n), got);
      got += n; next = dv.getUint32(o);
    }
    return out;
  }

  function record(buf) {
    const b = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let [hsize, p] = (() => { let v = 0, i = 0; for (; i < 9; i++) { const x = buf[i]; v = v * 128 + (x & 0x7f); if (x < 0x80) break; } return [v, i + 1]; })();
    const types = [];
    while (p < hsize) {
      let v = 0;
      for (let i = 0; i < 9; i++) { const x = buf[p++]; v = v * 128 + (x & 0x7f); if (x < 0x80) break; }
      types.push(v);
    }
    let d = hsize;
    const vals = [];
    const int = (n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + buf[d + i]; if (buf[d] & 0x80) v -= 2 ** (8 * n); return v; };
    for (const t of types) {
      if (t === 0) vals.push(null);
      else if (t >= 1 && t <= 6) { const n = [0, 1, 2, 3, 4, 6, 8][t]; vals.push(n === 8 ? Number(b.getBigInt64(d)) : int(n)); d += n; }
      else if (t === 7) { vals.push(b.getFloat64(d)); d += 8; }
      else if (t === 8) vals.push(0);
      else if (t === 9) vals.push(1);
      else if (t >= 12) {
        const n = t % 2 ? (t - 13) / 2 : (t - 12) / 2;
        vals.push(t % 2 ? dec.decode(buf.subarray(d, d + n)) : buf.slice(d, d + n));
        d += n;
      } else vals.push(null);
    }
    return vals;
  }

  function* walk(page) {
    const o = pageOff(page) + (page === 1 ? 100 : 0);
    const type = u8[o];
    const cells = dv.getUint16(o + 3);
    const hdr = type === 0x05 || type === 0x02 ? 12 : 8;
    const base = pageOff(page);
    if (type === 0x0d) {
      for (let i = 0; i < cells; i++) {
        let p = base + dv.getUint16(o + hdr + i * 2);
        let size, rowid;
        [size, p] = varint(p);
        [rowid, p] = varint(p);
        yield [rowid, record(payload(p, size))];
      }
    } else if (type === 0x05) {
      for (let i = 0; i < cells; i++) yield* walk(dv.getUint32(base + dv.getUint16(o + hdr + i * 2)));
      yield* walk(dv.getUint32(o + 8));
    } else throw new Error('지원하지 않는 SQLite 페이지 형식입니다.');
  }

  const master = [...walk(1)].map(([, v]) => ({ type: v[0], name: v[1], root: v[3], sql: v[4] })).filter((m) => m.type === 'table');
  const columnsOf = (sql) => {
    const body = sql.slice(sql.indexOf('(') + 1, sql.lastIndexOf(')'));
    const parts = []; let depth = 0, cur = '';
    for (const ch of body) {
      if (ch === '(') depth++; else if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
    }
    parts.push(cur);
    return parts.map((s) => s.trim()).filter((s) => s && !/^(primary|unique|constraint|foreign|check)\b/i.test(s))
      .map((s) => { const m = /^(?:"([^"]+)"|\[([^\]]+)\]|`([^`]+)`|(\S+))(.*)$/s.exec(s); return { name: m[1] || m[2] || m[3] || m[4], pk: /integer\s+primary\s+key/i.test(s) }; });
  };
  const pageCount = dv.getUint32(28);
  const info = { size: u8.length, pageSize, pageCount, truncated: pageCount > 0 && u8.length < pageCount * pageSize };
  return {
    tables: master.map((m) => m.name),
    info,
    columns(name) {
      const m = master.find((x) => x.name.toLowerCase() === String(name).toLowerCase());
      return m ? columnsOf(m.sql).map((c) => c.name) : [];
    },
    read(name) {
      const m = master.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!m) return [];
      const cols = columnsOf(m.sql);
      return [...walk(m.root)].map(([rowid, v]) => {
        const o = {};
        cols.forEach((c, i) => { o[c.name] = c.pk && v[i] == null ? rowid : v[i] ?? null; });
        return o;
      });
    },
  };
}

const pad2 = (n) => String(n).padStart(2, '0');
function kstIso(ms) {
  const d = new Date(Math.floor(ms / 1000) * 1000 + 9 * 3600e3);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

/**
 * 편한가계부 백업 → 거래 목록(엑셀 내보내기와 같은 모양).
 * DO_TYPE: 0 수입, 1 지출, 3 이체 출금(엑셀의 '이체지출'), 4 이체 입금(짝 — 엑셀처럼 제외), 7·8 잔액 수정(제외).
 */
export function parseMoneyManagerBackup(buffer, fileName = '') {
  const db = readSqlite(buffer);
  // 표 이름은 대소문자 무시, 이름이 달라도 거래 표 모양(ZDATE·ZMONEY·DO_TYPE 열)이면 같은 표로 본다
  // 아이폰(Core Data)판은 표·열 이름이 모두 Z로 시작한다(ZINOUTCOME / ZASSETUID …)
  const TX = db.tables.find((t) => t.toUpperCase() === 'INOUTCOME')
    || db.tables.find((t) => { const c = db.columns(t).map((x) => x.toUpperCase()); return ['ZDATE', 'ZMONEY', 'DO_TYPE'].every((k) => c.includes(k)); })
    || db.tables.find((t) => t.toUpperCase() === 'ZINOUTCOME')
    || db.tables.find((t) => { const c = db.columns(t).map((x) => x.toUpperCase()); return ['ZDATE', 'ZAMOUNT', 'ZDO_TYPE', 'ZASSETUID'].every((k) => c.includes(k)); });
  if (!TX) {
    const i = db.info, sz = `${(i.size / 1048576).toFixed(1)}MB`;
    const why = i.truncated ? `파일이 끝까지 내려받아지지 않은 것 같습니다(${sz} / 원래 ${(i.pageCount * i.pageSize / 1048576).toFixed(1)}MB). 편한가계부에서 백업 파일을 다시 만들어 드라이브에 올려 주세요.`
      : !db.tables.length ? `파일 안에서 표를 하나도 찾지 못했습니다(${sz}). 편한가계부에서 백업 파일을 다시 만들어 올려 주세요.`
      : `이 파일에서 찾은 표: ${db.tables.slice(0, 14).join(', ')}${db.tables.length > 14 ? ` 외 ${db.tables.length - 14}개` : ''}(${sz}). 편한가계부 '백업/복원'에서 만든 .mmbak인지 확인해 주세요.`;
    return { ok: false, error: `편한가계부 백업 형식(INOUTCOME 표)이 아닙니다. ${why}`, tables: db.tables, info: i, transactions: [] };
  }
  const ios = db.columns(TX).some((c) => String(c.name || c).toUpperCase() === 'ZDO_TYPE');
  // 두 방식을 같은 모양으로 맞춘다: 아이폰판은 날짜가 2001-01-01 기준 '초', 금액은 ZAMOUNT(계좌 기준 ZAMOUNTACCOUNT)
  const IOS_EPOCH = 978307200;
  const assets = ios
    ? new Map(db.read('ZASSET').map((a) => [String(a.ZUID), a.ZNICNAME || '']))
    : new Map(db.read('ASSETS').map((a) => [String(a.uid), a.NIC_NAME || '']));
  const cats = ios
    ? new Map(db.read('ZCATEGORY').map((c) => [String(c.ZUID), { NAME: c.ZNAME, pUid: c.ZPUID }]))
    : new Map(db.read('ZCATEGORY').map((c) => [String(c.uid), c]));
  const catPath = (uid) => {
    const c = cats.get(String(uid));
    if (!c) return ['미분류', '미분류'];
    const parent = c.pUid && !['0', ''].includes(String(c.pUid)) ? cats.get(String(c.pUid)) : null;
    return parent ? [parent.NAME, c.NAME] : [c.NAME, '미분류'];
  };
  const TYPE = { 0: '수입', 1: '지출', 3: '이체지출' };
  const out = [];
  let skipped = 0, adjust = 0, future = 0;
  const until = Date.now() + 9 * 3600e3; // 예약 입력된 미래 거래는 그날이 되면 반영
  for (const raw of db.read(TX)) {
    const r = ios ? {
      IS_DEL: raw.ZISDEL, DO_TYPE: raw.ZDO_TYPE, ZDATE: (Number(raw.ZDATE) + IOS_EPOCH) * 1000,
      AMOUNT_ACCOUNT: raw.ZAMOUNTACCOUNT, ZMONEY: raw.ZAMOUNT, ZCONTENT: raw.ZCONTENT, ZDATA: raw.ZMEMO,
      assetUid: raw.ZASSETUID, toAssetUid: raw.ZTOASSETUID, ctgUid: raw.ZCATEGORYUID, uid: raw.ZUID,
    } : raw;
    if (Number(r.IS_DEL) === 1) continue;
    const dt = Number(r.DO_TYPE);
    if (dt === 7 || dt === 8) { adjust++; continue; }
    const type = TYPE[dt];
    if (!type) continue;
    const ms = Number(r.ZDATE);
    if (ms + 9 * 3600e3 > until + 86400e3) { future++; continue; }
    const amount = Math.abs(Number(r.AMOUNT_ACCOUNT ?? r.ZMONEY) || Number(r.ZMONEY) || 0);
    if (!ms || !amount) { skipped++; continue; }
    const date = kstIso(ms);
    let category, subcategory;
    if (dt === 3) { category = assets.get(String(r.toAssetUid)) || '미분류'; subcategory = '미분류'; }
    else [category, subcategory] = catPath(r.ctgUid);
    const tx = {
      date, month: date.slice(0, 7), type,
      asset: assets.get(String(r.assetUid)) || '',
      category: category || '미분류', subcategory: subcategory || '미분류',
      description: String(r.ZCONTENT || '').trim(), memo: String(r.ZDATA || '').trim(),
      amount, source: fileName,
    };
    // 백업에는 거래마다 고유 번호(uid)가 있어, 같은 날 같은 금액의 실제 거래 여러 건이 합쳐지지 않게 id에 넣는다
    tx.id = hashId([tx.date, tx.asset, tx.category, tx.subcategory, tx.description, tx.amount, tx.type, r.uid].join('␟'));
    out.push(tx);
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  return { ok: true, transactions: out, skipped, adjust, future, sheetName: '편한가계부 백업' };
}
