import crypto from 'node:crypto';
import { validateX12Envelope } from './x12Envelope';
import { EdiMapping } from './ediMapping';

export interface Parsed850Line { line_no: number; partner_sku: string; qty: number; uom: string; unit_price?: number; }
export interface Parsed850Doc {
  po_number: string; po_date?: string; delivery_date?: string; ship_to?: { name?: string; code?: string };
  sender_id: string; receiver_id: string; control_no: { isa: string; gs: string; st: string };
  lines: Parsed850Line[]; st_index: number;
}
export interface Parse850Options { receiverId?: string; senderId?: string; partnerId?: string; mapping?: EdiMapping; }
export interface Parse850Result {
  ok: boolean;
  docs?: Parsed850Doc[];
  error?: { code: string; message?: string; st_index?: number; doc_id?: string; [k: string]: any };
}

export function computeInbound850DocId(partnerId: string, poNumber: string | null | undefined, rawText: string, stIndex = 0): string {
  const cleanPo = (poNumber || '').trim();
  const raw = cleanPo.length > 0 ? cleanPo : (rawText || '').trim();
  const hash = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
  return cleanPo.length > 0 ? `IN850_${partnerId}_${hash}` : `IN850ERR_${partnerId}_${hash}_${stIndex}`;
}

function isValidYmd(val: string): boolean {
  if (!/^\d{8}$/.test(val)) return false;
  const y = parseInt(val.slice(0, 4), 10);
  const m = parseInt(val.slice(4, 6), 10);
  const d = parseInt(val.slice(6, 8), 10);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const days = [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return d <= days[m - 1];
}

export function parseX12_850(input: string | Buffer | Uint8Array, opts?: Parse850Options): Parse850Result {
  let text = '';
  if (Buffer.isBuffer(input) || input instanceof Uint8Array) {
    if (input.length > 819200) return { ok: false, error: { code: 'PAYLOAD_TOO_LARGE' } };
    if (input.length === 0) return { ok: false, error: { code: 'NOT_X12' } };
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(input); } catch { return { ok: false, error: { code: 'INVALID_ENCODING' } }; }
  } else if (typeof input === 'string') {
    if (Buffer.byteLength(input, 'utf8') > 819200) return { ok: false, error: { code: 'PAYLOAD_TOO_LARGE' } };
    if (input.length === 0) return { ok: false, error: { code: 'NOT_X12' } };
    text = input;
  } else return { ok: false, error: { code: 'NOT_X12' } };

  const clean = text.replace(/^\uFEFF/, '').trim();
  const envVal = validateX12Envelope(clean);
  if (!envVal.ok) return { ok: false, error: envVal.error! };

  const el = clean.charAt(3);
  const seg = clean.charAt(105) === '\r' || clean.charAt(105) === '\n' ? '\n' : clean.charAt(105);
  const segments = (seg === '\n' ? clean.split(/\r?\n/) : clean.split(seg)).map((s) => s.trim()).filter(Boolean);

  const isa = segments.find((s) => s.startsWith(`ISA${el}`))!.split(el);
  const gs = segments.find((s) => s.startsWith(`GS${el}`))!.split(el);
  const senderId = (isa[6] || '').trim();
  const receiverId = (isa[8] || '').trim();

  if (opts?.receiverId && receiverId !== opts.receiverId.trim()) return { ok: false, error: { code: 'RECEIVER_MISMATCH' } };
  if (opts?.senderId && senderId !== opts.senderId.trim()) return { ok: false, error: { code: 'SENDER_MISMATCH' } };

  const expIsaVer = opts?.mapping?.isa_version || '00401';
  const expGsVer = opts?.mapping?.gs_version || '004010';
  if ((isa[12] || '').trim() !== expIsaVer || (gs[8] || '').trim() !== expGsVer) return { ok: false, error: { code: 'VERSION_UNSUPPORTED' } };
  if (gs[1] !== 'PO') return { ok: false, error: { code: 'NOT_850' } };

  const docs: Parsed850Doc[] = [];
  let inTx = false;
  let curSt: string[] = [];
  let curStIndex = 0;

  for (const s of segments) {
    if (s.startsWith(`ST${el}`)) {
      inTx = true;
      curSt = [s];
    } else if (s.startsWith(`SE${el}`)) {
      curSt.push(s);
      inTx = false;
      curStIndex++;
      const res = parseSingle850(curSt, el, isa[13], gs[6], senderId, receiverId, curStIndex, clean, opts);
      if (!res.ok) return res;
      if (res.doc) docs.push(res.doc);
    } else if (inTx) curSt.push(s);
  }

  return docs.length === 0 ? { ok: false, error: { code: 'NOT_850' } } : { ok: true, docs };
}

function parseSingle850(
  segs: string[], el: string, isa13: string, gs6: string, senderId: string, receiverId: string,
  stIdx: number, rawText: string, opts?: Parse850Options
): { ok: true; doc: Parsed850Doc } | { ok: false; error: any } {
  const stParts = segs[0].split(el);
  if (stParts[1] !== '850') return { ok: false, error: { code: 'NOT_850' } };

  const beg = segs.find((s) => s.startsWith(`BEG${el}`))?.split(el);
  const poNumber = beg ? (beg[opts?.mapping?.po_number_element || 3] || '').trim() : '';
  if (!poNumber) {
    return { ok: false, error: { code: 'BEG03_EMPTY', st_index: stIdx, doc_id: computeInbound850DocId(opts?.partnerId || receiverId, '', rawText, stIdx) } };
  }

  const cur = segs.find((s) => s.startsWith(`CUR${el}`))?.split(el);
  if (cur && cur[2]?.trim() !== 'KRW') return { ok: false, error: { code: 'CURRENCY_UNSUPPORTED' } };

  const dtm = segs.find((s) => s.startsWith(`DTM${el}`))?.split(el);
  let deliveryDate: string | undefined;
  if (dtm) {
    const rawDtm = dtm[2]?.trim() || '';
    if (!isValidYmd(rawDtm)) return { ok: false, error: { code: 'INVALID_DATE' } };
    deliveryDate = `${rawDtm.slice(0, 4)}-${rawDtm.slice(4, 6)}-${rawDtm.slice(6, 8)}`;
  }

  const n1 = segs.find((s) => s.startsWith(`N1${el}`))?.split(el);
  const shipTo = n1 ? { name: n1[2]?.trim(), code: n1[4]?.trim() } : undefined;

  const po1Segs = segs.filter((s) => s.startsWith(`PO1${el}`));
  if (po1Segs.length === 0) return { ok: false, error: { code: 'NO_LINES' } };
  if (po1Segs.length > 200) return { ok: false, error: { code: 'TOO_MANY_LINES' } };

  const lines: Parsed850Line[] = [];
  const seenLines = new Set<number>();

  for (const p of po1Segs) {
    const parts = p.split(el);
    const lineNo = parseInt(parts[1], 10);
    if (isNaN(lineNo) || seenLines.has(lineNo)) return { ok: false, error: { code: 'DUP_LINE_NUMBER' } };
    seenLines.add(lineNo);

    const numQty = Number(parts[2]?.trim() || '');
    if (isNaN(numQty) || !Number.isInteger(numQty)) return { ok: false, error: { code: 'QTY_NOT_INTEGER' } };
    if (numQty <= 0) return { ok: false, error: { code: 'QTY_INVALID' } };

    let unitPrice: number | undefined;
    if (parts[4]) {
      const numPrice = Number(parts[4].trim());
      if (isNaN(numPrice) || !Number.isInteger(numPrice)) return { ok: false, error: { code: 'PRICE_NOT_INTEGER' } };
      if (numPrice < 0) return { ok: false, error: { code: 'PRICE_INVALID' } };
      unitPrice = numPrice;
    }
    lines.push({ line_no: lineNo, partner_sku: (parts[7] || parts[6] || parts[5] || '').trim(), qty: numQty, uom: parts[3]?.trim() || 'EA', unit_price: unitPrice });
  }

  const rawPoDate = beg?.[5]?.trim() || '';
  const poDate = isValidYmd(rawPoDate) ? `${rawPoDate.slice(0, 4)}-${rawPoDate.slice(4, 6)}-${rawPoDate.slice(6, 8)}` : undefined;

  return {
    ok: true,
    doc: {
      po_number: poNumber, po_date: poDate, delivery_date: deliveryDate, ship_to: shipTo,
      sender_id: senderId, receiver_id: receiverId, control_no: { isa: isa13.trim(), gs: gs6.trim(), st: stParts[2]?.trim() || '' },
      lines, st_index: stIdx,
    },
  };
}
