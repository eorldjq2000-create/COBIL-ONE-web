import type { RouteContext } from '../../http/types';
import { HttpError } from '../../http/errors';
import type { ApprovalInstanceRow } from './types';
import type { Source } from './documentAccess';
import { processApprovedOrder } from '../../purchasing/approval';
import { postCountAdjustment } from '../../inventory/approval';
import { isLinkEnabled } from '../../modules/hasModules';
import { tryCreateExpenseApprovalJournal } from '../../finance/autoFlowJournals';
import { todayKst } from '../../time/kstDate';

export interface CompletionEvidence {
  company_id: string;
  branch_id: string | null;
  requester_id: string;
  actor_id: string;
  document_type: string;
  document_id: string;
  document_version: number;
  instance_id: string;
  action_id: string;
  idempotency_key: string;
}

export function requireApprovalIntegration(documentType: string): void {
  if (
    documentType !== 'PURCHASE_ORDER' &&
    documentType !== 'PO' &&
    documentType !== 'STOCKTAKE' &&
    documentType !== 'inventory_count' &&
    documentType !== 'EXPENSE_CLAIM' &&
    documentType !== 'expense_claim'
  ) {
    throw new HttpError(503, 'APPROVAL_SOURCE_UNSUPPORTED', '원문 담당자의 결재 연계가 필요합니다');
  }
}

export async function completeApproval(ctx: RouteContext, instance: ApprovalInstanceRow, source: Source, actionId: string) {
  if (!ctx.idempotencyKey || source.id !== instance.document_id || source.document_type !== instance.document_type || !actionId) {
    throw new HttpError(409, 'APPROVAL_EVIDENCE_INVALID', '결재 증거를 다시 확인해 주세요');
  }
  const evidence: CompletionEvidence = {
    company_id: ctx.companyId, branch_id: source.branch_id, requester_id: instance.requester_id,
    actor_id: ctx.memberId, document_type: source.document_type, document_id: source.id,
    document_version: source.version, instance_id: instance.id, action_id: actionId,
    idempotency_key: ctx.idempotencyKey,
  };
  requireApprovalIntegration(evidence.document_type);

  if (evidence.document_type === 'PURCHASE_ORDER' || evidence.document_type === 'PO') {
    if (!(await isLinkEnabled(ctx.client, evidence.company_id, 'L3'))) return { skippedLinks: ['L3'] };
    return await processApprovedOrder(
      ctx.client,
      evidence.company_id,
      evidence.actor_id,
      evidence.document_id,
      evidence.instance_id
    );
  }

  if (evidence.document_type === 'STOCKTAKE' || evidence.document_type === 'inventory_count') {
    return await postCountAdjustment(
      ctx.client,
      evidence.company_id,
      evidence.branch_id,
      evidence.actor_id,
      evidence.document_id,
      {
        approval_instance_id: evidence.instance_id,
        idempotency_key: evidence.idempotency_key,
      }
    );
  }

  if (evidence.document_type === 'EXPENSE_CLAIM' || evidence.document_type === 'expense_claim') {
    await ctx.client.query(
      `UPDATE app.expense_claim SET status = 'APPROVED', updated_at = clock_timestamp(), updated_by = $3
       WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
      [evidence.company_id, evidence.document_id, evidence.actor_id],
    );
    const eLines = await ctx.client.query<{ account_id: string | null; amount_krw: string }>(
      `SELECT account_id, amount_krw FROM app.expense_line
       WHERE company_id = $1 AND expense_claim_id = $2 AND cancelled_at IS NULL ORDER BY line_no`,
      [evidence.company_id, evidence.document_id],
    );
    const journalEntry = await tryCreateExpenseApprovalJournal({
      client: ctx.client, companyId: evidence.company_id, branchId: evidence.branch_id,
      memberId: evidence.actor_id, claimId: evidence.document_id,
      lines: eLines.rows.map((r) => ({ account_id: r.account_id, amount_krw: Number(r.amount_krw) })),
      postingDate: todayKst(), idempotencyKey: evidence.idempotency_key,
    });
    return { expense_claim_id: evidence.document_id, status: 'APPROVED', ...(journalEntry ? { journal_entry: journalEntry } : {}) };
  }

  throw new HttpError(503, 'APPROVAL_SOURCE_UNSUPPORTED', '원문 담당자의 결재 연계가 필요합니다');
}
