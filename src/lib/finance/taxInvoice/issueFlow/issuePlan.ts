// 발행 시작·결과 반영 순수 함수 (DB·네트워크 없음)
import { toProviderInvoice, type ProviderInvoice } from '../providerInvoice';
import { taxIssueWindow } from '../issueWindow';
import { findDuplicateCandidates, type CandidateInvoiceDocument } from '../duplicates';
import type { IssueResult } from '../provider';
import type { PartySnapshot, TaxInvoiceItem } from '../schema';
import { TaxFlowError } from './errors';
import { isYmd, mgtKeyFor, singleItem } from './snapshots';
import type { StoredOutcome } from './types';

export interface IssueStartInput {
  invoiceId: string;
  doc: Record<string, unknown>;
  today: string;
  holidays: readonly string[];
  buyer: PartySnapshot | null;
  supplier: PartySnapshot;
  itemName: string;
}

export interface IssueStartPlan {
  isModify: boolean;
  writeDate: string;
  window: 'ON_TIME' | 'LATE' | null;
  attempt: number;
  mgtKey: string;
  items: TaxInvoiceItem[];
  buyer: PartySnapshot;
  invoice: ProviderInvoice;
}

/** 발행을 새로 시작할 수 있는 상태: 아직 발행 시도가 없거나, 공급자가 확정 거부(FAILED)한 경우만 */
export const ISSUE_START_STATES: readonly (string | undefined)[] = [undefined, 'FAILED'];

export function planIssueStart(input: IssueStartInput): IssueStartPlan {
  const { doc, today } = input;
  const type = typeof doc.type === 'string' && doc.type.trim() ? doc.type.trim() : '매출';
  if (type !== '매출') throw new TaxFlowError('ISSUE_TYPE_NOT_SUPPORTED');

  const state = typeof doc.issue_state === 'string' ? doc.issue_state : undefined;
  if (!ISSUE_START_STATES.includes(state)) throw new TaxFlowError('ILLEGAL_STATE', { issue_state: state });

  const isModify = doc.issue_type === 'MODIFY';
  const rawDate = isYmd(doc.write_date) ? doc.write_date : doc.date;
  if (!isYmd(rawDate)) throw new TaxFlowError('INVALID_INPUT', { field: 'write_date' });
  const writeDate = rawDate;
  if (writeDate > today) throw new TaxFlowError('WRITE_DATE_IN_FUTURE');

  let window: IssueStartPlan['window'] = null;
  if (!isModify) {
    const w = taxIssueWindow(writeDate, today, input.holidays);
    if (w.state === 'EXPIRED') throw new TaxFlowError('ISSUE_WINDOW_EXPIRED', { deadline: w.deadline });
    window = w.state;
  }

  const supply = doc.supply_amount;
  if (typeof supply !== 'number' || !Number.isSafeInteger(supply) || supply === 0 || (!isModify && supply < 0)) {
    throw new TaxFlowError('INVALID_INPUT', { field: 'supply_amount' });
  }

  const docBuyer = doc.buyer_snapshot as PartySnapshot | undefined;
  const buyer = input.buyer || (docBuyer && typeof docBuyer.corp_num === 'string' ? docBuyer : null);
  if (!buyer) throw new TaxFlowError('INVALID_INPUT', { field: 'buyer' });

  const docItems = Array.isArray(doc.items) ? (doc.items as TaxInvoiceItem[]) : null;
  const items = isModify && docItems && docItems.length > 0 ? docItems : [singleItem(input.itemName, supply)];
  const attempt = (typeof doc.issue_attempt === 'number' ? doc.issue_attempt : 0) + 1;
  const mgtKey = mgtKeyFor(input.invoiceId, attempt);

  const built = toProviderInvoice(
    {
      write_date: writeDate,
      items,
      supply_amount: supply,
      tax_amount: typeof doc.tax_amount === 'number' ? doc.tax_amount : undefined,
      issue_type: isModify ? 'MODIFY' : 'NORMAL',
      modify_code: typeof doc.modify_code === 'number' ? doc.modify_code : undefined,
      tax_type: doc.tax_type === 'ZERO_TAX' ? 'ZERO_TAX' : 'TAX',
      org_nts_confirm_no: typeof doc.org_nts_confirm_no === 'string' ? doc.org_nts_confirm_no : undefined,
    },
    input.supplier,
    buyer
  );
  if (!built.ok) throw new TaxFlowError('INVOICE_BUILD_FAILED', { reason: built.code, field: built.field ?? null });

  return { isModify, writeDate, window, attempt, mgtKey, items, buyer, invoice: built.invoice };
}

const LIVE_STATES = ['PENDING', 'UNKNOWN', 'UNKNOWN_REVIEW', 'ISSUED'];

/** 같은 사업자·작성일·공급가로 이미 발행(진행)된 정발행 건 */
export function duplicateIds(
  invoiceId: string,
  plan: IssueStartPlan,
  supply: number,
  candidates: CandidateInvoiceDocument[]
): string[] {
  if (plan.isModify) return [];
  const live = candidates.filter(
    (c) => LIVE_STATES.includes(String(c.issue_state)) && c.issue_type !== 'MODIFY'
  );
  return findDuplicateCandidates(
    { id: invoiceId, write_date: plan.writeDate, supply_amount: supply, buyer_snapshot: plan.buyer },
    live
  ).map((c) => String(c.id));
}

export interface IssueOutcome {
  patch: Record<string, unknown>;
  outcome: StoredOutcome;
}

/** 공급자 발행 결과 → 문서 patch + 응답. 결과 불명·관리번호 중복은 실패로 단정하지 않는다(조회로 확정) */
export function issueOutcome(
  result: IssueResult,
  ctx: { invoiceId: string; window: IssueStartPlan['window']; ts: unknown }
): IssueOutcome {
  const base = { invoice_id: ctx.invoiceId, window: ctx.window };
  if (result.ok === true) {
    const confirm = result.ntsConfirmNum;
    return {
      patch: {
        issue_state: 'ISSUED',
        nts_status: 'WAITING',
        issued_at: ctx.ts,
        issue_error: null,
        ...(confirm ? { nts_confirm_no: confirm, app_no: confirm } : {}),
      },
      outcome: { ok: true, body: { success: true, ...base, issue_state: 'ISSUED' } },
    };
  }
  if (result.ok === 'unknown' || result.code === 'DUPLICATE_MGT_KEY') {
    return {
      patch: { issue_state: 'UNKNOWN', issue_error: { code: result.code, message: result.message.slice(0, 200) } },
      outcome: { ok: false, code: 'PROVIDER_RESULT_UNKNOWN', detail: { ...base, issue_state: 'UNKNOWN' }, body: {} },
    };
  }
  return {
    patch: {
      issue_state: 'FAILED',
      nts_sync_due: false,
      issue_error: {
        code: result.code,
        message: result.message.slice(0, 200),
        ...(result.vendorCode !== undefined ? { vendor_code: result.vendorCode } : {}),
      },
    },
    outcome: {
      ok: false,
      code: 'PROVIDER_FAILED',
      detail: {
        ...base,
        issue_state: 'FAILED',
        provider_code: result.code,
        ...(result.retryable !== undefined ? { retryable: result.retryable } : {}),
        provider_message: result.message.slice(0, 200),
      },
      body: {},
    },
  };
}
