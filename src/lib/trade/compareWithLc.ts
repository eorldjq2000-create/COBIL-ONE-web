/**
 * Letter of Credit Comparison Pure Functions
 * Evaluates trade documents against LC requirements.
 * Result values are limited to 'MATCH' | 'CANDIDATE' | 'UNVERIFIABLE'.
 */

import { normalizePort } from './portAliases';
import { parseWeightKg } from './tradeAmounts';
import { bankingDaysElapsed, isStale, presentationDeadline } from './ucpDates';

export interface CompareItem {
  rule: string;
  doc_value: string | number | null;
  lc_value: string | number | null;
  result: 'MATCH' | 'CANDIDATE' | 'UNVERIFIABLE';
  note: string;
}

export interface CompareCounts {
  candidate: number;
  unverifiable: number;
  match: number;
}

export interface CompareResult {
  items: CompareItem[];
  counts: CompareCounts;
}

const unwrap = (v: unknown): unknown => (v !== null && typeof v === 'object' && 'value' in v ? (v as { value: unknown }).value : v);

function normCurr(raw: unknown): string {
  const s = String(raw ?? '').trim().toUpperCase();
  return s === 'US$' || s === '$' ? 'USD' : s === 'WON' || s === '₩' ? 'KRW' : s;
}

function portStr(v: unknown): string {
  if (v && typeof v === 'object') return String((v as Record<string, unknown>).locode || (v as Record<string, unknown>).code || (v as Record<string, unknown>).name || '').trim();
  return String(v ?? '').trim();
}
function checkPort(rule: string, doc: unknown, lc: unknown): CompareItem {
  const d = portStr(doc), l = portStr(lc);
  if (!d) return { rule, doc_value: null, lc_value: l || null, result: 'UNVERIFIABLE', note: '서류 없음' };
  if (!l) return { rule, doc_value: d, lc_value: null, result: 'UNVERIFIABLE', note: '신용장 항구 정보 없음' };
  const dn = normalizePort(d), ln = normalizePort(l);
  if (dn.status !== 'OK' || !dn.code || ln.status !== 'OK' || !ln.code) {
    return { rule, doc_value: d, lc_value: l, result: 'UNVERIFIABLE', note: '항구 코드 확인 불가' };
  }
  const match = dn.code === ln.code;
  return { rule, doc_value: d, lc_value: l, result: match ? 'MATCH' : 'CANDIDATE', note: match ? `${rule} 일치` : `${rule} 불일치 후보` };
}
function checkShipDate(doc: unknown, lc: unknown): CompareItem {
  const d = String(doc ?? '').trim(), l = String(lc ?? '').trim();
  if (!d) return { rule: '선적일', doc_value: null, lc_value: l || null, result: 'UNVERIFIABLE', note: '서류 없음' };
  if (!l) return { rule: '선적일', doc_value: d, lc_value: null, result: 'UNVERIFIABLE', note: '신용장 최종 선적일 정보 없음' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^\d{4}-\d{2}-\d{2}$/.test(l)) {
    return { rule: '선적일', doc_value: d, lc_value: l, result: 'UNVERIFIABLE', note: '날짜 형식 오류' };
  }
  const match = d <= l;
  return { rule: '선적일', doc_value: d, lc_value: l, result: match ? 'MATCH' : 'CANDIDATE', note: match ? '선적일 기한 내' : '최종 선적일 경과 후보' };
}
function checkPresentation(onBoard: unknown, pDaysRaw: unknown, pDate?: string, holidays: string[] = []): CompareItem {
  const ob = String(onBoard ?? '').trim(), pDays = Number(pDaysRaw ?? 21) || 21;
  if (!pDate?.trim()) return { rule: '제시기간', doc_value: null, lc_value: `${pDays}일`, result: 'UNVERIFIABLE', note: '제시일 정보 없음' };
  if (!ob) return { rule: '제시기간', doc_value: null, lc_value: `${pDays}일`, result: 'UNVERIFIABLE', note: '서류 없음' };
  const deadline = presentationDeadline(ob, pDays, holidays);
  if (!deadline) return { rule: '제시기간', doc_value: pDate, lc_value: `${pDays}일`, result: 'UNVERIFIABLE', note: '날짜 형식 오류' };
  const match = pDate <= deadline;
  return { rule: '제시기간', doc_value: pDate, lc_value: deadline, result: match ? 'MATCH' : 'CANDIDATE', note: match ? '제시기간 내' : '제시기간 경과 후보' };
}
function checkBankExam(pDate?: string, todayKst?: string, holidays: string[] = []): CompareItem {
  if (!pDate?.trim() || !todayKst?.trim()) {
    return { rule: '은행 심사 5영업일 경과', doc_value: null, lc_value: '5영업일', result: 'UNVERIFIABLE', note: !pDate?.trim() ? '제시일 정보 없음' : '오늘 날짜 정보 없음' };
  }
  const res = bankingDaysElapsed(pDate, todayKst, holidays);
  if (!res) return { rule: '은행 심사 5영업일 경과', doc_value: pDate, lc_value: '5영업일', result: 'UNVERIFIABLE', note: '날짜 계산 불가' };
  const match = !res.isExamPeriodOver;
  return { rule: '은행 심사 5영업일 경과', doc_value: `${res.elapsed}영업일`, lc_value: '5영업일', result: match ? 'MATCH' : 'CANDIDATE', note: match ? '심사 기간 내' : '심사 기간 경과 후보' };
}
function checkStale(onBoard: unknown, pDaysRaw: unknown, todayKst?: string, holidays: string[] = []): CompareItem {
  const ob = String(onBoard ?? '').trim(), pDays = Number(pDaysRaw ?? 21) || 21;
  if (!ob || !todayKst?.trim()) {
    return { rule: 'Stale B/L', doc_value: null, lc_value: `${pDays}일`, result: 'UNVERIFIABLE', note: !ob ? '서류 없음' : '오늘 날짜 정보 없음' };
  }
  const res = isStale(ob, pDays, todayKst, holidays);
  if (!res) return { rule: 'Stale B/L', doc_value: ob, lc_value: `${pDays}일`, result: 'UNVERIFIABLE', note: '날짜 계산 불가' };
  return { rule: 'Stale B/L', doc_value: todayKst, lc_value: res.deadline, result: res.isStale ? 'CANDIDATE' : 'MATCH', note: res.isStale ? 'Stale B/L 후보' : 'Stale B/L 아님' };
}
function checkWeight(docW: unknown, lcW: unknown): CompareItem {
  if (docW === null || docW === undefined || String(docW).trim() === '') {
    return { rule: '총중량', doc_value: null, lc_value: lcW != null ? `${lcW} kg` : null, result: 'UNVERIFIABLE', note: '서류 없음' };
  }
  if (lcW === null || lcW === undefined || String(lcW).trim() === '' || Number(lcW) <= 0) {
    return { rule: '총중량', doc_value: `${docW} kg`, lc_value: null, result: 'UNVERIFIABLE', note: '신용장 최대 중량 정보 없음' };
  }
  let dKg = Number(docW);
  if (isNaN(dKg)) {
    const p = parseWeightKg(docW);
    if (!p.ok || p.kg === undefined) return { rule: '총중량', doc_value: String(docW), lc_value: `${lcW} kg`, result: 'UNVERIFIABLE', note: '중량 형식 오류' };
    dKg = p.kg;
  }
  const lKg = Number(lcW);
  if (isNaN(lKg)) return { rule: '총중량', doc_value: `${dKg} kg`, lc_value: String(lcW), result: 'UNVERIFIABLE', note: '신용장 중량 형식 오류' };
  const match = dKg <= lKg;
  return { rule: '총중량', doc_value: `${dKg} kg`, lc_value: `${lKg} kg`, result: match ? 'MATCH' : 'CANDIDATE', note: match ? '최대 중량 이하' : '최대 중량 초과 후보' };
}
function checkAmount(iCur: unknown, iAmt: unknown, lCur: unknown, lAmt: unknown, tolRaw: unknown): CompareItem {
  if (iAmt === null || iAmt === undefined || String(iAmt).trim() === '') {
    return { rule: '송장 금액', doc_value: null, lc_value: lAmt != null ? String(lAmt) : null, result: 'UNVERIFIABLE', note: '서류 없음' };
  }
  if (lAmt === null || lAmt === undefined || String(lAmt).trim() === '') {
    return { rule: '송장 금액', doc_value: String(iAmt), lc_value: null, result: 'UNVERIFIABLE', note: '신용장 금액 정보 없음' };
  }
  const ic = normCurr(iCur), lc = normCurr(lCur);
  if (!ic || !lc || ic !== lc) {
    return { rule: '송장 금액', doc_value: `${ic || '미지정'} ${iAmt}`, lc_value: `${lc || '미지정'} ${lAmt}`, result: 'CANDIDATE', note: '통화 불일치 후보' };
  }
  const mult = ic === 'KRW' || ic === 'JPY' ? 1 : 100;
  const iv = Number(String(iAmt).replace(/,/g, '')), lv = Number(String(lAmt).replace(/,/g, ''));
  if (isNaN(iv) || isNaN(lv)) return { rule: '송장 금액', doc_value: String(iAmt), lc_value: String(lAmt), result: 'UNVERIFIABLE', note: '금액 형식 오류' };
  const tol = Math.max(0, Number(tolRaw ?? 0) || 0);
  const maxMinor = Math.floor(Math.round(lv * (1 + tol / 100) * mult));
  const match = Math.round(iv * mult) <= maxMinor;
  const lcDisp = tol > 0 ? `${lc} ${lv.toLocaleString()} (+${tol}%)` : `${lc} ${lv.toLocaleString()}`;
  return { rule: '송장 금액', doc_value: `${ic} ${iv.toLocaleString()}`, lc_value: lcDisp, result: match ? 'MATCH' : 'CANDIDATE', note: match ? '신용장 한도 내' : '신용장 금액 초과 후보' };
}
function checkLcNumber(invLc: unknown, lcNo: unknown): CompareItem {
  const i = String(invLc ?? '').trim(), l = String(lcNo ?? '').trim();
  if (!i) return { rule: '송장의 신용장 번호', doc_value: null, lc_value: l || null, result: 'UNVERIFIABLE', note: '송장 신용장 번호 없음' };
  if (!l) return { rule: '송장의 신용장 번호', doc_value: i, lc_value: null, result: 'UNVERIFIABLE', note: '신용장 번호 정보 없음' };
  const match = i.toUpperCase() === l.toUpperCase();
  return { rule: '송장의 신용장 번호', doc_value: i, lc_value: l, result: match ? 'MATCH' : 'CANDIDATE', note: match ? '신용장 번호 일치' : '신용장 번호 불일치 후보' };
}
function checkPartial(partialRaw: unknown, bls?: string[]): CompareItem | null {
  if (partialRaw !== 'PROHIBITED') return null;
  const count = new Set((bls || []).map(s => String(s ?? '').trim()).filter(Boolean)).size;
  if (count >= 2) return { rule: '분할선적', doc_value: `${count}건`, lc_value: 'PROHIBITED', result: 'CANDIDATE', note: '분할선적 금지 신용장에 B/L 2건' };
  return { rule: '분할선적', doc_value: `${count}건`, lc_value: 'PROHIBITED', result: 'UNVERIFIABLE', note: '이 B/L 이 전량인지 서류만으로 알 수 없음' };
}

function extractDocs(docs: unknown): { bl?: Record<string, any>; invoice?: Record<string, any>; packing?: Record<string, any> } {
  const res: { bl?: Record<string, any>; invoice?: Record<string, any>; packing?: Record<string, any> } = {};
  if (!docs || typeof docs !== 'object') return res;
  if (Array.isArray(docs)) {
    for (const d of docs) {
      if (!d || typeof d !== 'object') continue;
      const type = String(d.type || d.doc_type || d.document_type || '').toUpperCase();
      const f = d.fields && typeof d.fields === 'object' ? d.fields : d;
      if (type === 'BL' || (!type && (f.bl_number || f.on_board_date || f.port_of_loading))) res.bl = f;
      else if (type === 'INVOICE' || (!type && (f.invoice_number || f.total_amount))) res.invoice = f;
      else if (type === 'PACKING' || (!type && (f.packing_number || f.packages_total))) res.packing = f;
    }
  } else {
    const o = docs as Record<string, any>;
    res.bl = (o.bl || o.BL)?.fields || o.bl || o.BL || ((o.bl_number || o.on_board_date) ? o : undefined);
    res.invoice = (o.invoice || o.INVOICE)?.fields || o.invoice || o.INVOICE || ((o.invoice_number || o.total_amount) ? o : undefined);
    res.packing = (o.packing || o.PACKING)?.fields || o.packing || o.PACKING || ((o.packing_number || o.gross_weight_kg) ? o : undefined);
  }
  return res;
}

export function compareWithLc(
  docs: unknown,
  lc: Record<string, any>,
  ctx: { presentation_date?: string; bank_holidays?: string[]; today_kst: string; confirmed_bl_numbers_for_lc?: string[] }
): CompareResult {
  const { bl, invoice, packing } = extractDocs(docs), h = ctx?.bank_holidays || [], today = ctx?.today_kst || '';
  const items: CompareItem[] = [
    checkPort('선적항', unwrap(bl?.port_of_loading), unwrap(lc?.port_of_loading)),
    checkPort('양륙항', unwrap(bl?.port_of_discharge), unwrap(lc?.port_of_discharge)),
    checkShipDate(unwrap(bl?.on_board_date ?? bl?.onboard_date), unwrap(lc?.latest_shipment_date)),
    checkPresentation(unwrap(bl?.on_board_date ?? bl?.onboard_date), unwrap(lc?.presentation_days), ctx?.presentation_date, h),
    checkBankExam(ctx?.presentation_date, today, h),
    checkStale(unwrap(bl?.on_board_date ?? bl?.onboard_date), unwrap(lc?.presentation_days), today, h),
    checkWeight(unwrap(packing?.gross_weight_kg ?? bl?.gross_weight_kg), unwrap(lc?.max_gross_weight_kg ?? lc?.max_weight_kg)),
    checkAmount(unwrap(invoice?.currency), unwrap(invoice?.total_amount), unwrap(lc?.currency), unwrap(lc?.amount), unwrap(lc?.tolerance_pct)),
    checkLcNumber(unwrap(invoice?.lc_number), unwrap(lc?.lc_number)),
  ];
  const p = checkPartial(lc?.partial_shipment, ctx?.confirmed_bl_numbers_for_lc);
  if (p) items.push(p);

  return {
    items,
    counts: {
      candidate: items.filter(i => i.result === 'CANDIDATE').length,
      unverifiable: items.filter(i => i.result === 'UNVERIFIABLE').length,
      match: items.filter(i => i.result === 'MATCH').length,
    },
  };
}
