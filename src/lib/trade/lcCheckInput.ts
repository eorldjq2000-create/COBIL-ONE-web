import { TradeDocError } from '@/lib/trade/tradeDocModel';
import { parseYmd } from '@/lib/trade/ucpDates';

export interface ParsedLcCheckInput {
  lc_id: string;
  presentation_date: string | null;
  include_doc_ids: string[] | null;
  doc_rev: number | null;
  expected_lc_rev: number | null;
  request_id: string | null;
}

const LC_ID_REGEX = /^[A-Za-z0-9_.~!*'()%-]{1,200}$/;
const DOC_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const REQUEST_ID_REGEX = /^[A-Za-z0-9_-]{16,64}$/;

export function parseLcCheckInput(
  body: unknown,
  save: boolean
): ParsedLcCheckInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new TradeDocError('INVALID_INPUT');
  }

  const rec = body as Record<string, unknown>;
  const allowedKeys = save
    ? ['lc_id', 'presentation_date', 'include_doc_ids', 'doc_rev', 'expected_lc_rev', 'request_id']
    : ['lc_id', 'presentation_date', 'include_doc_ids'];

  for (const k of Object.keys(rec)) {
    if (!allowedKeys.includes(k)) {
      throw new TradeDocError('INVALID_INPUT');
    }
  }

  const rawLcId = rec.lc_id;
  if (typeof rawLcId !== 'string' || !LC_ID_REGEX.test(rawLcId)) {
    throw new TradeDocError('INVALID_INPUT');
  }
  const lc_id = rawLcId;

  let presentation_date: string | null = null;
  if ('presentation_date' in rec && rec.presentation_date !== null && rec.presentation_date !== undefined) {
    const rawDate = rec.presentation_date;
    if (typeof rawDate !== 'string' || !parseYmd(rawDate)) {
      throw new TradeDocError('PRESENTATION_DATE_INVALID');
    }
    presentation_date = rawDate;
  }

  let include_doc_ids: string[] | null = null;
  if ('include_doc_ids' in rec && rec.include_doc_ids !== null && rec.include_doc_ids !== undefined) {
    const rawArr = rec.include_doc_ids;
    if (!Array.isArray(rawArr) || rawArr.length > 10) {
      throw new TradeDocError('INVALID_INPUT');
    }
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const item of rawArr) {
      if (typeof item !== 'string' || !DOC_ID_REGEX.test(item) || seen.has(item)) {
        throw new TradeDocError('INVALID_INPUT');
      }
      seen.add(item);
      ids.push(item);
    }
    include_doc_ids = ids;
  }

  let doc_rev: number | null = null;
  let expected_lc_rev: number | null = null;
  let request_id: string | null = null;

  if (save) {
    const rawDocRev = rec.doc_rev;
    if (typeof rawDocRev !== 'number' || !Number.isInteger(rawDocRev) || rawDocRev < 1) {
      throw new TradeDocError('INVALID_INPUT');
    }
    doc_rev = rawDocRev;

    const rawLcRev = rec.expected_lc_rev;
    if (typeof rawLcRev !== 'number' || !Number.isInteger(rawLcRev) || rawLcRev < 1) {
      throw new TradeDocError('INVALID_INPUT');
    }
    expected_lc_rev = rawLcRev;

    const rawRequestId = rec.request_id;
    if (typeof rawRequestId !== 'string' || !REQUEST_ID_REGEX.test(rawRequestId)) {
      throw new TradeDocError('INVALID_INPUT');
    }
    request_id = rawRequestId;
  } else {
    if ('doc_rev' in rec || 'expected_lc_rev' in rec || 'request_id' in rec) {
      throw new TradeDocError('INVALID_INPUT');
    }
  }

  return {
    lc_id,
    presentation_date,
    include_doc_ids,
    doc_rev,
    expected_lc_rev,
    request_id,
  };
}
