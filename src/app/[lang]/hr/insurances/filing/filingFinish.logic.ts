import { buildCreateBody, type CandidateItem } from './filingEditor.logic';
import type { FilingAgency, FilingBatchKind } from './filingBatch.logic';
import { canAccessInsuranceTab } from '@/app/[lang]/hr/insurances/components/insuranceView.logic';

export type FilingActionKey =
  | 'CREATE_FILE'
  | 'RE_DOWNLOAD'
  | 'MARK_FILED'
  | 'DISCARD'
  | 'CREATE_CORRECTION'
  | 'VIEW_CORRECTION';

export const ACTION_LABELS: Record<FilingActionKey, string> = {
  CREATE_FILE: '파일 만들기',
  RE_DOWNLOAD: '다시 받기',
  MARK_FILED: '제출 완료로 표시',
  DISCARD: '폐기',
  CREATE_CORRECTION: '정정 묶음 만들기',
  VIEW_CORRECTION: '정정 묶음 보기',
};

export const FILING_FINISH_KOREAN_STRINGS = [
  '파일 만들기',
  '다시 받기',
  '제출 완료로 표시',
  '폐기',
  '정정 묶음 만들기',
  '정정 묶음 보기',
] as const;

export interface FilingBatchFinishTarget {
  status: string;
  kind?: string | null;
  agency_result?: string | null;
  corrected_by_batch_id?: string | null;
}

export interface ActionsForOptions {
  errorCount?: number;
  user?: unknown;
}

export function actionsFor(
  batch: FilingBatchFinishTarget | null | undefined,
  options?: ActionsForOptions | number,
  legacyUser?: unknown
): FilingActionKey[] {
  if (!batch || !batch.status) return [];

  let errorCount: number | undefined;
  let user: unknown;

  if (typeof options === 'number') {
    errorCount = options;
    user = legacyUser;
  } else if (options && typeof options === 'object') {
    errorCount = options.errorCount;
    user = options.user ?? legacyUser;
  }

  const isWithholding = batch.kind === 'WITHHOLDING_STATEMENT';
  const hasWithholdingAccess = isWithholding
    ? user ? canAccessInsuranceTab('ledger', user) : false
    : true;

  if (batch.status === 'DRAFT') {
    const list: FilingActionKey[] = [];
    if (errorCount === 0 && hasWithholdingAccess) list.push('CREATE_FILE');
    list.push('DISCARD');
    return list;
  }

  if (batch.status === 'GENERATED') {
    const list: FilingActionKey[] = [];
    if (errorCount === 0 && hasWithholdingAccess) list.push('CREATE_FILE');
    list.push('MARK_FILED', 'DISCARD');
    return list;
  }

  if (batch.status === 'FILED') {
    const list: FilingActionKey[] = [];
    if (options !== undefined && hasWithholdingAccess) list.push('RE_DOWNLOAD');
    if (batch.agency_result === 'HAD_ERRORS') {
      list.push(batch.corrected_by_batch_id ? 'VIEW_CORRECTION' : 'CREATE_CORRECTION');
    }
    return list;
  }

  return [];
}

export interface FiledFormInput {
  agency_result?: 'NO_ERROR' | 'HAD_ERRORS' | 'UNKNOWN' | string | null;
  receipt_no?: string | null;
  submission_note?: string | null;
}

export type BuildFiledResult =
  | {
      ok: true;
      agency_result: 'NO_ERROR' | 'HAD_ERRORS' | 'UNKNOWN';
      receipt_no: string | null;
      submission_note: string | null;
      body: { agency_result: 'NO_ERROR' | 'HAD_ERRORS' | 'UNKNOWN'; receipt_no: string | null; submission_note: string | null };
    }
  | { ok: false; code: 'RECEIPT_NO_TOO_LONG' | 'NOTE_TOO_LONG' | 'AGENCY_RESULT_REQUIRED'; reason: 'RECEIPT_NO_TOO_LONG' | 'NOTE_TOO_LONG' | 'AGENCY_RESULT_REQUIRED' };

export function buildFiledBody(form: FiledFormInput): BuildFiledResult {
  const result = form.agency_result;
  if (!result || (result !== 'NO_ERROR' && result !== 'HAD_ERRORS' && result !== 'UNKNOWN')) {
    return { ok: false, code: 'AGENCY_RESULT_REQUIRED', reason: 'AGENCY_RESULT_REQUIRED' };
  }
  const rawReceipt = form.receipt_no !== undefined && form.receipt_no !== null ? form.receipt_no.trim() : null;
  const receiptNo = rawReceipt && rawReceipt.length > 0 ? rawReceipt : null;
  if (receiptNo && receiptNo.length > 40) {
    return { ok: false, code: 'RECEIPT_NO_TOO_LONG', reason: 'RECEIPT_NO_TOO_LONG' };
  }

  const rawNote = form.submission_note !== undefined && form.submission_note !== null ? form.submission_note.trim() : null;
  const submissionNote = rawNote && rawNote.length > 0 ? rawNote : null;
  if (submissionNote && submissionNote.length > 200) {
    return { ok: false, code: 'NOTE_TOO_LONG', reason: 'NOTE_TOO_LONG' };
  }

  const agencyResult = result as 'NO_ERROR' | 'HAD_ERRORS' | 'UNKNOWN';
  const body = { agency_result: agencyResult, receipt_no: receiptNo, submission_note: submissionNote };
  return { ok: true, ...body, body };
}

export interface OriginalBatchForCorrection {
  id: string;
  kind: FilingBatchKind;
  agency: FilingAgency;
  period?: string | null;
  lines?: Array<{ uid: string; event_id?: string; employee_name?: string; excluded?: boolean }>;
}

export type BuildCorrectionResult =
  | { ok: true; correction_of_batch_id: string; body: Record<string, unknown>; [key: string]: unknown }
  | { ok: false; code: 'NO_TARGETS'; reason: 'NO_TARGETS' };

export function buildCorrectionBody(original: OriginalBatchForCorrection): BuildCorrectionResult {
  const activeLines = (original?.lines || []).filter((l) => !l.excluded);
  if (activeLines.length === 0) {
    return { ok: false, code: 'NO_TARGETS', reason: 'NO_TARGETS' };
  }
  const candidates: CandidateItem[] = activeLines.map((l) => ({
    key: l.event_id || l.uid,
    uid: l.uid,
    name: l.employee_name || '',
    disabled: false,
  }));
  const base = buildCreateBody(original.kind, original.agency, original.period || undefined, candidates);
  const body = { ...base, correction_of_batch_id: original.id };
  return { ok: true, ...body, body };
}

export function showReturnedBanner(
  batch: { status?: string | null; agency_result?: string | null } | null | undefined
): boolean {
  if (!batch) return false;
  return batch.status === 'FILED' && batch.agency_result === 'HAD_ERRORS';
}
