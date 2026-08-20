import { DocumentReference, FieldValue, Firestore } from 'firebase-admin/firestore';
import { logAuditAction } from '@/utils/auditLogger';

export interface ExecuteSyncParams {
  db: Firestore;
  cc: string;
  branch_code?: string;
  uid: string;
  name?: string;
  position_name?: string;
  actionType: 'CREATE' | 'UPDATE' | 'SET' | 'DELETE' | string;
  targetCollection: string;
  docId?: string;
  data: any;
  idempotencyRef: DocumentReference;
  isOfflineSync: boolean;
}

export async function executeUniversalSync({
  db,
  cc,
  branch_code,
  uid,
  name,
  position_name,
  actionType,
  targetCollection,
  docId,
  data,
  idempotencyRef,
  isOfflineSync,
}: ExecuteSyncParams) {
  return await db.runTransaction(async (transaction) => {
    // 중복 요청 확인
    const ikeyDoc = await transaction.get(idempotencyRef);
    if (ikeyDoc.exists) {
      // [Phase 5] isOfflineSync면 바이패스 또는 5분 TTL 점검
      if (!isOfflineSync) {
        const keyData = ikeyDoc.data();
        const now = Date.now();
        const created_at = keyData?.created_at?.toMillis ? keyData.created_at.toMillis() : 0;
        if (now - created_at < 300000) {
          throw new Error(JSON.stringify({ message: 'Already processed', id: keyData?.id || docId }));
        }
      } else {
        // 오프라인 큐는 무조건 통과 (대조 안 함) -> 단, 상태가 PROCESSING이면 충돌 방어
        if (ikeyDoc.data()?.status === 'PROCESSING') {
          throw new Error('PROCESSING_COLLISION');
        }
      }
    }

    // 락(Lock)
    transaction.set(idempotencyRef, {
      status: 'PROCESSING',
      created_at: FieldValue.serverTimestamp(),
      api: 'universal-sync',
      uid,
    });

    let targetRef: DocumentReference;
    let finalDocId: string = docId || '';

    if (actionType === 'CREATE') {
      if (docId) {
        targetRef = db.collection('Companies').doc(cc).collection(targetCollection).doc(docId);
      } else {
        targetRef = db.collection('Companies').doc(cc).collection(targetCollection).doc();
        finalDocId = targetRef.id;
      }
      transaction.set(targetRef, {
        ...data,
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
      });

      logAuditAction(transaction, db, {
        company_code: cc,
        branchCode: branch_code || 'HQ',
        uid,
        name: name || 'Unknown',
        rank: position_name || '사원',
        module: targetCollection,
        action: 'CREATE',
        documentId: finalDocId,
        afterData: data,
      });
    } else if (actionType === 'UPDATE' && docId) {
      targetRef = db.collection('Companies').doc(cc).collection(targetCollection).doc(docId);
      const currentDoc = await transaction.get(targetRef);
      const beforeData = currentDoc.exists ? currentDoc.data() : {};

      transaction.update(targetRef, {
        ...data,
        updated_at: FieldValue.serverTimestamp(),
      });

      logAuditAction(transaction, db, {
        company_code: cc,
        branchCode: branch_code || 'HQ',
        uid,
        name: name || 'Unknown',
        rank: position_name || '사원',
        module: targetCollection,
        action: 'UPDATE',
        documentId: finalDocId,
        beforeData: beforeData,
        afterData: data,
      });
    } else if (actionType === 'SET' && docId) {
      targetRef = db.collection('Companies').doc(cc).collection(targetCollection).doc(docId);
      const currentDoc = await transaction.get(targetRef);
      const beforeData = currentDoc.exists ? currentDoc.data() : {};

      transaction.set(
        targetRef,
        {
          ...data,
          updated_at: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      logAuditAction(transaction, db, {
        company_code: cc,
        branchCode: branch_code || 'HQ',
        uid,
        name: name || 'Unknown',
        rank: position_name || '사원',
        module: targetCollection,
        action: currentDoc.exists ? 'UPDATE' : 'CREATE',
        documentId: finalDocId,
        beforeData: currentDoc.exists ? beforeData : undefined,
        afterData: data,
      });
    } else if (actionType === 'DELETE' && docId) {
      targetRef = db.collection('Companies').doc(cc).collection(targetCollection).doc(docId);
      const currentDoc = await transaction.get(targetRef);
      const beforeData = currentDoc.exists ? currentDoc.data() : {};

      transaction.delete(targetRef);

      logAuditAction(transaction, db, {
        company_code: cc,
        branchCode: branch_code || 'HQ',
        uid,
        name: name || 'Unknown',
        rank: position_name || '사원',
        module: targetCollection,
        action: 'DELETE',
        documentId: finalDocId,
        beforeData: beforeData,
      });
    } else {
      throw new Error('Invalid actionType or missing docId for UPDATE/SET/DELETE');
    }

    // 성공 후 락 완료
    transaction.update(idempotencyRef, {
      status: 'COMPLETED',
      id: finalDocId,
    });

    return { success: true, id: finalDocId };
  });
}
