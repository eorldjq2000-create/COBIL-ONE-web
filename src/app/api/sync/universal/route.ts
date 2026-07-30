import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue, DocumentReference } from 'firebase-admin/firestore';
import { logAuditAction } from '@/utils/auditLogger';

// 🚀 [Phase 7] 서버 사이드 화이트리스트 (클라이언트 임의 컬렉션 접근 원천 차단)
const COLLECTION_PERMISSION_MAP: Record<string, string> = {
  'SalesOrders': 'canApproveOrders',
  'PurchaseOrders': 'canApproveOrders',
  'Estimates': 'canApproveOrders',
  'Clients': 'canManageWarehouse', // 예시 권한 매핑
  'Inventory_Transactions': 'canManageWarehouse',
  'Projects': 'canWriteFinance', // 프로젝트는 재무/관리 권한 연동 예시
  // 필요 시 화이트리스트 추가
};

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { company_code: cc, permission_level, role, name, position_name, branch_code } = authResult.userData;
    const uid = authResult.uid;
    const db = getAdminDb();
    
    // 🚀 [Phase 5] 멱등성 검증
    const idempotencyKey = req.headers.get('Idempotency-Key');
    if (!idempotencyKey) {
      return NextResponse.json({ error: 'Idempotency-Key header is required' }, { status: 400 });
    }

    const isOfflineSync = req.headers.get('X-Offline-Sync') === 'true';
    const idempotencyRef = db.collection('Companies').doc(cc).collection('IdempotentKeys').doc(idempotencyKey);
    
    const body = await req.json();
    const { actionType, targetCollection, docId, data, storageUrls } = body;

    if (!actionType || !targetCollection || !data) {
      return NextResponse.json({ error: 'Missing required payload fields' }, { status: 400 });
    }

    // 🚀 [Phase 7] 화이트리스트 기반 권한 검증 (동적 차단)
    const requiredPermission = COLLECTION_PERMISSION_MAP[targetCollection];
    if (!requiredPermission) {
      // 화이트리스트에 없는 컬렉션 접근 시도 (해킹 또는 미지원)
      return NextResponse.json({ error: `Permission Denied: Collection ${targetCollection} is not allowed for universal sync` }, { status: 403 });
    }

    // [Phase 4] 권한 레벨 검증 (예: canApproveOrders는 permission_level >= 5 등)
    // 여기서는 간단히 isMaster 이거나 permission_level >= 5 로 가정
    let hasAccess = false;
    if (role === 'master' || role === 'ceo') hasAccess = true;
    else if (requiredPermission === 'canApproveOrders' && (permission_level && permission_level >= 5)) hasAccess = true;
    else if (requiredPermission === 'canManageWarehouse' && (permission_level && permission_level >= 4)) hasAccess = true;
    else if (requiredPermission === 'canWriteFinance' && (permission_level && permission_level >= 6)) hasAccess = true;

    if (!hasAccess) {
      // 🚀 고아 Storage URL 구출: Storage 업로드는 성공했으나 여기서 403 거절될 경우
      if (storageUrls && storageUrls.length > 0) {
         // DLQ에 보존
         await db.collection("System_DLQ").add({
           original_collection: targetCollection,
           payload_data: data,
           error_message: "Permission Denied at Universal Sync Route",
           orphaned_storage_urls: storageUrls,
           user_uid: uid,
           company_code: cc,
           attempted_at: FieldValue.serverTimestamp()
         });
      }
      return NextResponse.json({ error: "Permission Denied: Insufficient dynamic privileges" }, { status: 403 });
    }

    const result = await db.runTransaction(async (transaction) => {
      // 중복 요청 확인
      const ikeyDoc = await transaction.get(idempotencyRef);
      if (ikeyDoc.exists) {
        // [Phase 5] isOfflineSync면 바이패스 또는 5분 TTL 점검
        if (!isOfflineSync) {
           const data = ikeyDoc.data();
           const now = Date.now();
           const createdAt = data?.createdAt?.toMillis ? data.createdAt.toMillis() : 0;
           if (now - createdAt < 300000) {
             throw new Error(JSON.stringify({ message: 'Already processed', id: data?.id || docId }));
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
        createdAt: FieldValue.serverTimestamp(),
        api: 'universal-sync',
        uid
      });

      let targetRef: DocumentReference;
      let finalDocId = docId;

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
          companyCode: cc,
          branchCode: branch_code || 'HQ',
          uid,
          name: name || 'Unknown',
          rank: position_name || '사원',
          module: targetCollection,
          action: 'CREATE',
          documentId: finalDocId,
          afterData: data
        });
        
      } else if (actionType === 'UPDATE' && docId) {
        targetRef = db.collection('Companies').doc(cc).collection(targetCollection).doc(docId);
        const currentDoc = await transaction.get(targetRef);
        const beforeData = currentDoc.exists ? currentDoc.data() : {};
        
        transaction.update(targetRef, {
          ...data,
          updatedAt: FieldValue.serverTimestamp()
        });
        
        logAuditAction(transaction, db, {
          companyCode: cc,
          branchCode: branch_code || 'HQ',
          uid,
          name: name || 'Unknown',
          rank: position_name || '사원',
          module: targetCollection,
          action: 'UPDATE',
          documentId: finalDocId,
          beforeData: beforeData,
          afterData: data
        });
        
      } else if (actionType === 'SET' && docId) {
        targetRef = db.collection('Companies').doc(cc).collection(targetCollection).doc(docId);
        const currentDoc = await transaction.get(targetRef);
        const beforeData = currentDoc.exists ? currentDoc.data() : {};
        
        transaction.set(targetRef, {
          ...data,
          updatedAt: FieldValue.serverTimestamp()
        }, { merge: true });
        
        logAuditAction(transaction, db, {
          companyCode: cc,
          branchCode: branch_code || 'HQ',
          uid,
          name: name || 'Unknown',
          rank: position_name || '사원',
          module: targetCollection,
          action: currentDoc.exists ? 'UPDATE' : 'CREATE',
          documentId: finalDocId,
          beforeData: currentDoc.exists ? beforeData : undefined,
          afterData: data
        });
        
      } else if (actionType === 'DELETE' && docId) {
        targetRef = db.collection('Companies').doc(cc).collection(targetCollection).doc(docId);
        const currentDoc = await transaction.get(targetRef);
        const beforeData = currentDoc.exists ? currentDoc.data() : {};
        
        transaction.delete(targetRef);
        
        logAuditAction(transaction, db, {
          companyCode: cc,
          branchCode: branch_code || 'HQ',
          uid,
          name: name || 'Unknown',
          rank: position_name || '사원',
          module: targetCollection,
          action: 'DELETE',
          documentId: finalDocId,
          beforeData: beforeData
        });
        
      } else {
        throw new Error('Invalid actionType or missing docId for UPDATE/SET/DELETE');
      }

      // 성공 후 락 완료
      transaction.update(idempotencyRef, {
        status: 'COMPLETED',
        id: finalDocId
      });

      return { success: true, id: finalDocId };
    });

    return NextResponse.json(result);

  } catch (error: any) {
    console.error('Universal Sync API error:', error);
    if (error.message.startsWith('{') && error.message.includes('Already processed')) {
      const parsed = JSON.parse(error.message);
      return NextResponse.json({ success: true, bypassed: true, id: parsed.id }, { status: 200 });
    }
    if (error.message === 'PROCESSING_COLLISION') {
      return NextResponse.json({ error: '이미 병합 처리 중입니다.' }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
