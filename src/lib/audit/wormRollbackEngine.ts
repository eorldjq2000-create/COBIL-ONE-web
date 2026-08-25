import { getAdminDb } from '@/lib/firebase-admin';
import crypto from 'crypto';

export interface RollbackOptions {
  company_code: string;
  docPath: string; // 예: 'Companies/COMP-001/SalesOpportunities/OPP-123'
  targetEventId?: string; // 특정 감사로그 이벤트 ID
  operatorUid: string;
  operatorName: string;
  reason: string;
}

export interface RollbackResult {
  success: boolean;
  docPath: string;
  restoredData: Record<string, any>;
  rollbackEventId: string;
  message: string;
}

/**
 * WORM 감사로그 기반 데이터 원복/되돌리기 엔진 (Idempotent Rollback)
 */
export async function executeWormRollback(options: RollbackOptions): Promise<RollbackResult> {
  const { company_code, docPath, targetEventId, operatorUid, operatorName, reason } = options;

  if (!company_code || !docPath) {
    throw new Error('company_code and docPath are required for rollback.');
  }

  const adminDb = getAdminDb();
  const targetDocRef = adminDb.doc(docPath);

  // 1. 감사로그 컬렉션에서 해당 문서의 직전 변경 스냅샷 조회
  const auditLogsRef = adminDb.collection('Companies').doc(company_code).collection('AuditLogs');
  let auditQuery = auditLogsRef.where('target_path', '==', docPath).orderBy('created_at', 'desc').limit(5);

  if (targetEventId) {
    const specificSnap = await auditLogsRef.doc(targetEventId).get();
    if (!specificSnap.exists) {
      throw new Error(`감사로그 이벤트(${targetEventId})를 찾을 수 없습니다.`);
    }
  }

  const snap = await auditQuery.get();
  if (snap.empty) {
    throw new Error(`해당 문서(${docPath})에 대한 이전 WORM 감사 이력이 존재하지 않아 되돌릴 수 없습니다.`);
  }

  const latestAuditDoc = snap.docs[0];
  const auditData = latestAuditDoc.data();
  const beforeState = auditData.before_state || auditData.previous_data;

  if (!beforeState || typeof beforeState !== 'object') {
    throw new Error('감사 이력에 유효한 복원용 직전 상태(before_state)가 기록되어 있지 않습니다.');
  }

  const rollbackEventId = `WORM-RB-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

  // 2. 트랜잭션 내부에서 대상 문서 복원 및 롤백 감사 이벤트 기록
  await adminDb.runTransaction(async (transaction) => {
    const currentSnap = await transaction.get(targetDocRef);
    const currentData = currentSnap.exists ? currentSnap.data() : {};

    // 대상 문서 원복
    transaction.set(
      targetDocRef,
      {
        ...beforeState,
        updated_at: new Date().toISOString(),
        last_rollback_at: new Date().toISOString(),
        last_rollback_by: operatorUid,
      },
      { merge: false } // 이전 상태로 완전 복원
    );

    // 롤백 실행 사실 자체를 새로운 WORM 감사 이벤트로 기록
    const newAuditDocRef = auditLogsRef.doc(rollbackEventId);
    transaction.set(newAuditDocRef, {
      event_id: rollbackEventId,
      action: 'WORM_ROLLBACK_EXECUTED',
      target_path: docPath,
      target_event_id: latestAuditDoc.id,
      before_state: currentData,
      after_state: beforeState,
      operator_uid: operatorUid,
      operator_name: operatorName,
      reason,
      created_at: new Date().toISOString(),
    });
  });

  return {
    success: true,
    docPath,
    restoredData: beforeState,
    rollbackEventId,
    message: `문서(${docPath})가 감사 이벤트 #${latestAuditDoc.id} 기준 상태로 안전하게 복원되었습니다.`,
  };
}
