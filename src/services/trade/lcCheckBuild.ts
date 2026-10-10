import { ReviewDocType } from '@/lib/trade/tradeReviewRules';
import { LcInputDoc, docRefsOf } from '@/lib/trade/pickLcInputs';
import { compareWithLc } from '@/lib/trade/compareWithLc';
import { toKstDateString } from '@/lib/kst';

export interface LcCheckSnapshotItem {
  rule: string;
  doc_value: string | number | null;
  lc_value: string | number | null;
  result: 'MATCH' | 'CANDIDATE' | 'UNVERIFIABLE';
  note: string;
}

export interface LcCheckSnapshot {
  lc_id: string;
  lc_rev: number;
  doc_rev: number;
  doc_refs: { id: string; rev: number; doc_type: ReviewDocType }[];
  request_id: string | null;
  presentation_date: string | null;
  items: LcCheckSnapshotItem[];
  counts: {
    match: number;
    candidate: number;
    unverifiable: number;
  };
  at: number;
  by: string;
}

export function buildLcCheck(a: {
  lcId: string;
  lc: Record<string, any>;
  self: {
    id: string;
    rev: number;
    doc_type: ReviewDocType;
    fields: Record<string, any>;
  };
  others: LcInputDoc[];
  confirmedBlNumbers: string[];
  presentationDate: string | null;
  nowMs: number;
  uid: string;
  requestId: string | null;
}): LcCheckSnapshot {
  const allDocs = [a.self, ...a.others].map((d) => ({
    doc_type: d.doc_type,
    fields: d.fields,
  }));

  const holidays = Array.isArray(a.lc.bank_holidays) ? a.lc.bank_holidays : [];
  const todayKst = toKstDateString(new Date(a.nowMs));

  const compResult = compareWithLc(allDocs, a.lc, {
    presentation_date: a.presentationDate ?? undefined,
    bank_holidays: holidays,
    today_kst: todayKst,
    confirmed_bl_numbers_for_lc: a.confirmedBlNumbers,
  });

  const items: LcCheckSnapshotItem[] = compResult.items.map((i) => ({
    rule: i.rule,
    doc_value: i.doc_value === undefined ? null : i.doc_value,
    lc_value: i.lc_value === undefined ? null : i.lc_value,
    result: i.result,
    note: i.note,
  }));

  const lcRev = typeof a.lc.rev === 'number' ? a.lc.rev : 1;

  return {
    lc_id: a.lcId,
    lc_rev: lcRev,
    doc_rev: a.self.rev,
    doc_refs: docRefsOf(a.others),
    request_id: a.requestId,
    presentation_date: a.presentationDate,
    items,
    counts: {
      match: compResult.counts.match,
      candidate: compResult.counts.candidate,
      unverifiable: compResult.counts.unverifiable,
    },
    at: a.nowMs,
    by: a.uid,
  };
}
