import { FieldValue } from 'firebase-admin/firestore';

export interface AuditLogPayload {
  company_code: string;
  branchCode: string;
  uid: string;
  name: string;
  rank: string;
  module: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  documentId: string;
  beforeData?: any;
  afterData?: any;
}

export function generateSearchTokens(payload: AuditLogPayload): string[] {
  const rawTokens = [
    payload.name,
    payload.rank,
    payload.branchCode,
    payload.module,
    payload.action,
    payload.documentId
  ];
  
  const tokens = new Set<string>();
  
  rawTokens.forEach(t => {
    if (t) {
      const lower = t.toLowerCase();
      tokens.add(lower);
      // 하이픈 제거 정규화
      if (lower.includes('-')) {
        tokens.add(lower.replace(/-/g, ''));
      }
      // 공백 제거 정규화
      if (lower.includes(' ')) {
        tokens.add(lower.replace(/\s/g, ''));
      }
    }
  });

  return Array.from(tokens);
}

export function logAuditAction(transaction: any, db: any, payload: AuditLogPayload) {
  const auditRef = db.collection('Companies').doc(payload.company_code).collection('AuditLogs').doc();
  const searchTokens = generateSearchTokens(payload);

  const auditData: any = {
    branch_code: payload.branchCode,
    user_uid: payload.uid,
    user_name: payload.name,
    user_rank: payload.rank,
    module: payload.module,
    action: payload.action,
    document_id: payload.documentId,
    searchTokens: searchTokens,
    created_at: FieldValue.serverTimestamp()
  };

  if (payload.action === 'CREATE') {
    auditData.afterData = payload.afterData;
  } else if (payload.action === 'UPDATE') {
    // Diff 계산은 미들웨어 호출부에서 수행하거나 전체를 저장
    auditData.beforeData = payload.beforeData;
    auditData.afterData = payload.afterData;
  } else if (payload.action === 'DELETE') {
    auditData.snapshot = payload.beforeData;
  }

  transaction.set(auditRef, auditData);
}
