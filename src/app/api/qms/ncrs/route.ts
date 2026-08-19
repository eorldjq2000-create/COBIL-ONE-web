export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';

// GET /api/qms/ncrs - NCR 목록 조회
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const adminDb = getAdminDb();
    const snapshot = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('qms_ncrs')
      .orderBy('created_at', 'desc')
      .limit(100)
      .get();

    const items = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json({ success: true, items });
  } catch (error: any) {
    console.error('[QMS NCRs GET Error]', error);
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}

// POST /api/qms/ncrs - NCR 신규 등록
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const body = await req.json();
    const { title, source, item, lot, affected_qty, notes } = body;

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const docRef = companyRef.collection('qms_ncrs').doc();

    const ncrRecord = {
      ncr_number: `NCR-${new Date().toISOString().slice(0, 7).replace('-', '')}-${docRef.id.slice(0, 5).toUpperCase()}`,
      title: title || '부적합 보고서',
      source: source || 'INSPECTION_FAILURE',
      item: item || {},
      lot: lot || {},
      affected_qty: Number(affected_qty || 0),
      disposed_qty_total: 0,
      stage: 'UNDER_REVIEW',
      issuer_name: user_name || '품질담당자',
      issuer_id: uid,
      notes: notes || '',
      created_at: new Date().toISOString(),
    };

    await docRef.set(ncrRecord);

    return NextResponse.json({ success: true, ncrId: docRef.id, record: ncrRecord }, { status: 201 });
  } catch (error: any) {
    console.error('[QMS NCRs POST Error]', error);
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}

// PATCH /api/qms/ncrs - NCR 처분 결정 (REWORK일 때만 자동 작업지시 생성)
export async function PATCH(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const body = await req.json();
    const { ncrId, disposition } = body;

    if (!ncrId || !disposition || !disposition.disposition_type) {
      return NextResponse.json(
        { error: 'ncrId와 disposition (disposition_type 포함)은 필수 필드입니다.' },
        { status: 400 }
      );
    }

    const { disposition_type, rework_qty, reason, notes } = disposition;

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const ncrRef = companyRef.collection('qms_ncrs').doc(ncrId);

    let createdWorkOrderId: string | null = null;

    await adminDb.runTransaction(async (transaction) => {
      const ncrSnap = await transaction.get(ncrRef);
      if (!ncrSnap.exists) {
        throw new Error('대상 NCR 문서를 찾을 수 없습니다.');
      }

      const ncrData = ncrSnap.data() || {};
      const currentDisposedQty = Number(ncrData.disposed_qty_total || 0);
      const newQty = Number(rework_qty || ncrData.affected_qty || 0);

      const updatedDisposedQty = currentDisposedQty + newQty;

      // 1. NCR 문장에 처분 상태 및 총 처분수량 업데이트
      transaction.update(ncrRef, {
        disposition: {
          disposition_type,
          rework_qty: newQty,
          reason: reason || '',
          notes: notes || '',
          disposed_by: uid,
          disposed_by_name: user_name || '품질관리자',
          disposed_at: new Date().toISOString(),
        },
        disposed_qty_total: updatedDisposedQty,
        stage: updatedDisposedQty >= Number(ncrData.affected_qty || 0) ? 'CLOSED' : 'DISPOSITION_IN_PROGRESS',
        updated_at: new Date().toISOString(),
      });

      // 2. REWORK 처분일 때만 최소 버전의 PENDING 상태 작업지시(WorkOrders) 문서 생성
      if (disposition_type === 'REWORK') {
        const workOrderRef = companyRef.collection('WorkOrders').doc();
        createdWorkOrderId = workOrderRef.id;

        const workOrderData = {
          order_number: `WO-REWORK-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${workOrderRef.id.slice(0, 4).toUpperCase()}`,
          order_type: 'REWORK',
          status: 'PENDING',
          ncr_id: ncrId,
          ncr_number: ncrData.ncr_number || '',
          rework_reason: reason || ncrData.title || 'NCR 부적합 재작업',
          target_item: ncrData.item || {},
          target_lot: ncrData.lot || {},
          target_quantity: newQty,
          company_code: company_code,
          created_by_worker: uid,
          created_by_name: user_name || '품질부서',
          created_at: new Date().toISOString(),
          emergency_bypass_active: false,
          notes: `QMS NCR 처분결정에 따른 자동 생성 재작업 지시서 (NCR ID: ${ncrId})`,
        };

        transaction.set(workOrderRef, workOrderData);

        // 감사 로그 기록
        const auditRef = companyRef.collection('AuditTrailLogs').doc();
        transaction.set(auditRef, {
          event_type: 'CREATE_REWORK_WORKORDER_FROM_NCR',
          operator_id: uid,
          timestamp: new Date().toISOString(),
          description: `NCR(${ncrId}) REWORK 처분에 따른 자동 재작업지시(WO: ${workOrderRef.id}) 생성`,
          ncr_id: ncrId,
          work_order_id: workOrderRef.id,
        });
      }
    });

    return NextResponse.json({
      success: true,
      message: disposition_type === 'REWORK'
        ? 'NCR REWORK 처분 결정 및 자동 재작업 지시서가 생성되었습니다.'
        : `NCR ${disposition_type} 처분이 완료되었습니다.`,
      ncrId,
      disposition_type,
      workOrderId: createdWorkOrderId,
    });
  } catch (error: any) {
    console.error('[QMS NCRs PATCH Error]', error);
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}
