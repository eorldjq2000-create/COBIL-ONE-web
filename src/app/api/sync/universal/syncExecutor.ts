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

const CLIENT_BRANCH_FIELDS = ['branch_uid', 'branch_id', 'branchCode'];

// 지점 소속 필드는 서버만 정한다 — 클라이언트 data 의 해당 키를 제거한 사본(원본 불변)
export function stripClientBranchFields(data: any) {
  if (!data || typeof data !== 'object') return data;
  const copy = { ...data };
  for (const k of CLIENT_BRANCH_FIELDS) delete copy[k];
  return copy;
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
    // 1. 모든 읽기(Reads) 선행 실행 (Read-After-Write 방지)
    const ikeyDoc = await transaction.get(idempotencyRef);
    if (ikeyDoc.exists) {
      const keyData = ikeyDoc.data();
      if (!isOfflineSync) {
        const now = Date.now();
        const created_at = keyData?.created_at?.toMillis ? keyData.created_at.toMillis() : 0;
        if (now - created_at < 300000) {
          throw new Error(JSON.stringify({ message: 'Already processed', id: keyData?.id || docId }));
        }
      } else {
        if (keyData?.status === 'PROCESSING') {
          throw new Error('PROCESSING_COLLISION');
        }
        if (keyData?.status === 'COMPLETED') {
          return { success: true, duplicate: true, id: keyData?.id || docId };
        }
      }
    }

    let targetRef: DocumentReference;
    let finalDocId: string = docId || '';

    if (actionType === 'CREATE') {
      if (docId) {
        targetRef = db.collection('Companies').doc(cc).collection(targetCollection).doc(docId);
      } else {
        targetRef = db.collection('Companies').doc(cc).collection(targetCollection).doc();
        finalDocId = targetRef.id;
      }
    } else if (['UPDATE', 'SET', 'DELETE'].includes(actionType)) {
      if (!docId) {
        throw new Error('Invalid actionType or missing docId for UPDATE/SET/DELETE');
      }
      targetRef = db.collection('Companies').doc(cc).collection(targetCollection).doc(docId);
    } else {
      throw new Error('Invalid actionType or missing docId for UPDATE/SET/DELETE');
    }

    // 대상 문서 읽기 (UPDATE, SET, DELETE)
    let currentDoc: any = null;
    let beforeData: any = {};
    if (['UPDATE', 'SET', 'DELETE'].includes(actionType)) {
      currentDoc = await transaction.get(targetRef);
      beforeData = currentDoc.exists ? currentDoc.data() : {};
    }

    // 2. 모든 쓰기(Writes) 후속 실행
    // 락(Lock)
    transaction.set(idempotencyRef, {
      status: 'PROCESSING',
      created_at: FieldValue.serverTimestamp(),
      api: 'universal-sync',
      uid,
    });

    if (actionType === 'CREATE') {
      transaction.set(targetRef, {
        ...stripClientBranchFields(data),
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
    } else if (actionType === 'UPDATE') {
      transaction.update(targetRef, {
        ...stripClientBranchFields(data),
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
    } else if (actionType === 'SET') {
      transaction.set(
        targetRef,
        {
          ...stripClientBranchFields(data),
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
    } else if (actionType === 'DELETE') {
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
    }

    // 성공 후 락 완료
    transaction.update(idempotencyRef, {
      status: 'COMPLETED',
      id: finalDocId,
    });

    return { success: true, id: finalDocId };
  });
}
