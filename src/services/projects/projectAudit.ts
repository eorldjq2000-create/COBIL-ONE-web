import { docBranchUid } from '@/lib/branch/docBranch';
import type { AppUserData } from '@/lib/api-auth';
import { toKstDateString } from '@/lib/kst';

export interface LogProjectAuditParams {
  adminDb: FirebaseFirestore.Firestore;
  company_code: string;
  userData: AppUserData;
  action: 'CREATE' | 'UPDATE' | 'STATUS_CHANGE' | 'MILESTONE_UPDATE' | 'DELETE';
  documentId: string;
  description: string;
  beforeData?: unknown;
  afterData?: unknown;
}

export async function logProjectAudit(
  params: LogProjectAuditParams,
  tx?: FirebaseFirestore.Transaction
): Promise<void> {
  const { adminDb, company_code, userData, action, documentId, description, beforeData, afterData } = params;

  const branchUid = docBranchUid({ actor: userData });
  const nowIso = new Date().toISOString();
  const dateStr = toKstDateString(new Date());

  const auditCol = adminDb.collection('Companies').doc(company_code).collection('AuditTrailLogs');
  const auditDocRef = auditCol.doc();

  const auditData = {
    event_type: `PROJECT_${action}`,
    operator_id: userData.uid,
    operator_name: userData.user_name || userData.name || '사용자',
    operator_rank: userData.rank || '직원',
    timestamp: nowIso,
    kst_date: dateStr,
    module: 'PROJECTS',
    document_id: documentId,
    branch_uid: branchUid,
    description,
    before: beforeData || null,
    after: afterData || null,
  };

  if (tx) {
    tx.set(auditDocRef, auditData);
  } else {
    await auditDocRef.set(auditData);
  }
}
