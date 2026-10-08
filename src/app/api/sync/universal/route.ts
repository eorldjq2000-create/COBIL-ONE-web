import { NextResponse, NextRequest } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';
import { UserPermissions } from '@/contexts/AuthContext';
import { executeUniversalSync } from './syncExecutor';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { BranchForbiddenError } from '@/lib/branch/docBranch';

// 🚀 [Phase 7] 서버 사이드 화이트리스트 (클라이언트 임의 컬렉션 접근 원천 차단)
// Inventory_Transactions 는 서버 재고 API 전용(이력 위조 방지, 10-09 SEC6)
const COLLECTION_PERMISSION_MAP: Record<string, string> = {
  SalesOrders: 'canApproveOrders',
  PurchaseOrders: 'canApproveOrders',
  Estimates: 'canApproveOrders',
  Clients: 'canManageWarehouse',
  Projects: 'canWriteFinance',
};

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { company_code: cc, role, name, position_name, branch_code } = authResult.userData;
    if (!cc) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const uid = authResult.uid;
    const db = getAdminDb();
    const switchOn = await readBranchSwitch(db, cc);
    const actor = { ...authResult.userData, uid };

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
      return NextResponse.json(
        { error: `Permission Denied: Collection ${targetCollection} is not allowed for universal sync` },
        { status: 403 }
      );
    }

    // [Phase 4] 매트릭스 기반 권한 검증 (DB에서 실제 확인)
    const hasAccess =
      role === 'master' || role === 'ceo'
        ? true
        : await checkWritePermission(uid, cc, requiredPermission as keyof UserPermissions, db);

    if (!hasAccess) {
      // 🚀 고아 Storage URL 구출: Storage 업로드는 성공했으나 여기서 403 거절될 경우
      if (storageUrls && storageUrls.length > 0) {
        await db.collection('System_DLQ').add({
          original_collection: targetCollection,
          // dlq/route.ts 와 같은 50KB 상한
          payload_data: Buffer.byteLength(JSON.stringify(data), 'utf8') > 50 * 1024 ? { truncated: true } : data,
          error_message: 'Permission Denied at Universal Sync Route',
          orphaned_storage_urls: storageUrls,
          user_uid: uid,
          company_code: cc,
          attempted_at: FieldValue.serverTimestamp(),
          created_at: FieldValue.serverTimestamp(), resolved: false, error_reason: 'Permission Denied at Universal Sync Route',
        });
      }
      return NextResponse.json({ error: 'Permission Denied: Insufficient dynamic privileges' }, { status: 403 });
    }

    const result = await executeUniversalSync({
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
      actor,
      switchOn,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Universal Sync API error:', error);
    if ((BranchForbiddenError && error instanceof BranchForbiddenError) || error?.name === 'BranchForbiddenError') {
      return NextResponse.json({ error: '다른 지점 문서는 수정할 수 없습니다.' }, { status: 403 });
    }
    if (error.message.startsWith('{') && error.message.includes('Already processed')) {
      const parsed = JSON.parse(error.message);
      return NextResponse.json({ success: true, bypassed: true, id: parsed.id }, { status: 200 });
    }
    if (error.message === 'PROCESSING_COLLISION') {
      return NextResponse.json({ error: '이미 병합 처리 중입니다.' }, { status: 409 });
    }
    return apiError(error, '동기화 처리 중 오류가 발생했습니다.');
  }
}
