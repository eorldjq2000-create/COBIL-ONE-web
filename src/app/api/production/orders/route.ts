export const dynamic = 'force-dynamic';

import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';
import { normalizeItemIdentifier } from '@/lib/scm/itemIdentifierAdapter';
import { docBranchUid } from '@/lib/branch/docBranch';

export async function PATCH(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;
  const uid = authResult.uid;
  const adminDb = getAdminDb();
  const canWrite = await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
  if (!canWrite) {
    return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
  }

  try {
    const { orderId, action, targetWarehouseId, targetWarehouseName } = await request.json();

    if (!orderId || !action) {
      return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 });
    }

    const orderRef = adminDb.collection('Companies').doc(company_code).collection('ProductionOrders').doc(orderId);

    if (action === 'move') {
      if (!targetWarehouseId) {
        return NextResponse.json({ error: 'targetWarehouseId is required for move action' }, { status: 400 });
      }
      await orderRef.update({
        warehouse_id: targetWarehouseId,
        warehouse_name: targetWarehouseName || '',
        updated_at: FieldValue.serverTimestamp()
      });
      return NextResponse.json({ success: true, message: '작업 창고가 변경되었습니다.' });
    } else if (action === 'start') {
      await orderRef.update({
        status: 'IN_PROGRESS',
        updated_at: FieldValue.serverTimestamp()
      });
      return NextResponse.json({ success: true, message: '생산이 시작되었습니다.' });
    } else {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;
  const uid = authResult.uid;
  const userName = authResult.userData.user_name || '관리자';

  // 생산 지시 쓰기는 canWriteProduction 필수 — 매트릭스 기반 서버 검증
  const adminDb = getAdminDb();
  const canWrite = await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
  if (!canWrite) {
    return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
  }

  try {
    const { items } = await request.json();

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'items array is required' }, { status: 400 });
    }

    const batch = adminDb.batch();
    const ordersCol = adminDb.collection('Companies').doc(company_code).collection('ProductionOrders');
    const branchUid = docBranchUid({ actor: authResult.userData });

    let count = 0;
    for (const rawItem of items) {
      const canonical = normalizeItemIdentifier(rawItem);
      const product_name = canonical.itemName || String(rawItem.product_name || '').trim();
      const quantity = Number(rawItem.quantity) || 0;
      const warehouse_id = String(rawItem.warehouse_id || '').trim();
      const status = String(rawItem.status || 'PLANNED').trim();

      if (product_name && product_name !== '미지정 품목' && quantity > 0) {
        const newRef = ordersCol.doc();
        batch.set(newRef, {
          canonical_code: canonical.canonicalCode,
          mat_code: canonical.matCode,
          sku_code: canonical.skuCode,
          product_name,
          product_code: canonical.canonicalCode !== 'UNKNOWN' ? canonical.canonicalCode : '',
          warehouse_id,
          warehouse_name: warehouse_id === 'ALL' ? '전체 공용' : '',
          unit: canonical.unit || '개',
          quantity,
          status,
          materials: rawItem.materials || [],
          created_by: uid,
          creator_name: userName,
          created_at: FieldValue.serverTimestamp(),
          branch_uid: branchUid,
        });
        count++;
      }
    }

    if (count === 0) {
      return NextResponse.json({ error: '유효한 항목이 없습니다.' }, { status: 400 });
    }

    await batch.commit();
    return NextResponse.json({ success: true, count, message: `${count}건의 생산지시가 등록되었습니다.` });
  } catch (error: any) {
    return apiError(error);
  }
}
