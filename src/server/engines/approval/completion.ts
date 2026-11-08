import type { RouteContext } from '../../http/types';
import { HttpError } from '../../http/errors';
import type { ApprovalInstanceRow } from './types';
import type { Source } from './documentAccess';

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
  // P/I completion functions and C's version/freeze/participant guards are absent in this lane.
  // Joining requires a concrete same-client call here; a feature flag or no-op must not unlock approval.
  if (documentType !== 'PURCHASE_ORDER' && documentType !== 'STOCKTAKE') {
    throw new HttpError(503, 'APPROVAL_SOURCE_UNSUPPORTED', '원문 담당자의 결재 연계가 필요합니다');
  }
  throw new HttpError(503, 'APPROVAL_INTEGRATION_REQUIRED', '원문 동결과 업무 완료 연계를 먼저 반영해 주세요');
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
  return requireApprovalIntegration(evidence.document_type);
}
