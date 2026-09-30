export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { qmsDenied } from '@/lib/qms/qmsPermission';

// GET /api/qms/ncrs - NCR 목록 조회
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code } = authResult.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'view'); if (d) return d; }

    const adminDb = getAdminDb();
    const snapshot = await adminDb.collection('Companies').doc(company_code).collection('qms_ncrs').orderBy('created_at', 'desc').limit(100).get();
    const items = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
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
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'write'); if (d) return d; }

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
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'write'); if (d) return d; }

    const body = await req.json();
    const { ncrId, disposition } = body;
    if (!ncrId || !disposition || !disposition.disposition_type) {
      return NextResponse.json({ error: 'ncrId와 disposition (disposition_type 포함)은 필수 필드입니다.' }, { status: 400 });
    }

    const { disposition_type, rework_qty, reason, notes } = disposition;
    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const ncrRef = companyRef.collection('qms_ncrs').doc(ncrId);
    let createdWorkOrderId: string | null = null;

    await adminDb.runTransaction(async (transaction) => {
      const ncrSnap = await transaction.get(ncrRef);
      if (!ncrSnap.exists) {
        const err = new Error('대상 NCR 문서를 찾을 수 없습니다.');
        (err as any).statusCode = 404;
        throw err;
      }
      const ncrData = ncrSnap.data() || {};
      const currentStage = ncrData.stage || ncrData.status;
      if (currentStage === 'CLOSED') {
        const err = new Error('이미 종결(CLOSED)된 부적합 보고서는 처분할 수 없습니다.');
        (err as any).statusCode = 409;
        throw err;
      }

      const currentDisposedQty = Number(ncrData.disposed_qty_total || 0);
      const affectedQty = Number(ncrData.affected_qty || 0);

      let newQty: number;
      if (rework_qty !== undefined && rework_qty !== null) {
        if (typeof rework_qty !== 'number' || !Number.isInteger(rework_qty) || rework_qty < 1) {
          const err = new Error('처분 수량(rework_qty)은 1 이상의 정수여야 합니다.');
          (err as any).statusCode = 400;
          throw err;
        }
        newQty = rework_qty;
      } else {
        newQty = affectedQty - currentDisposedQty;
      }

      const updatedDisposedQty = currentDisposedQty + newQty;
      if (newQty < 1 || updatedDisposedQty > affectedQty) {
        const err = new Error(`처분 수량 합계(${updatedDisposedQty})가 대상 부적합 수량(${affectedQty})을 초과할 수 없습니다.`);
        (err as any).statusCode = 400;
        throw err;
      }

      // REWORK 처분 시 중복 재작업 지시 생성 방지
      if (disposition_type === 'REWORK') {
        let hasExistingRework = false;
        if (ncrData.rework_work_order_id) {
          hasExistingRework = true;
          createdWorkOrderId = ncrData.rework_work_order_id;
        } else {
          const existingWoQuery = companyRef.collection('WorkOrders').where('ncr_id', '==', ncrId).limit(1);
          const existingWoSnap = await transaction.get(existingWoQuery);
          if (existingWoSnap && !existingWoSnap.empty) {
            hasExistingRework = true;
            createdWorkOrderId = existingWoSnap.docs[0].id;
          }
        }

        if (!hasExistingRework) {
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
            company_code,
            created_by_worker: uid,
            created_by_name: user_name || '품질부서',
            created_at: new Date().toISOString(),
            emergency_bypass_active: false,
            notes: `QMS NCR 처분결정에 따른 자동 생성 재작업 지시서 (NCR ID: ${ncrId})`,
          };
          transaction.set(workOrderRef, workOrderData);
          transaction.set(companyRef.collection('AuditTrailLogs').doc(), {
            event_type: 'CREATE_REWORK_WORKORDER_FROM_NCR',
            operator_id: uid,
            timestamp: new Date().toISOString(),
            description: `NCR(${ncrId}) REWORK 처분에 따른 자동 재작업지시(WO: ${workOrderRef.id}) 생성`,
            ncr_id: ncrId,
            work_order_id: workOrderRef.id,
          });
        }
      }

      transaction.update(ncrRef, {
        disposition: {
          disposition_type, rework_qty: newQty, reason: reason || '', notes: notes || '',
          disposed_by: uid, disposed_by_name: user_name || '품질관리자', disposed_at: new Date().toISOString(),
        },
        disposed_qty_total: updatedDisposedQty,
        stage: updatedDisposedQty >= affectedQty ? 'CLOSED' : 'DISPOSITION_IN_PROGRESS',
        ...(createdWorkOrderId ? { rework_work_order_id: createdWorkOrderId } : {}),
        updated_at: new Date().toISOString(),
      });
    });

    return NextResponse.json({
      success: true,
      message: disposition_type === 'REWORK' ? 'NCR REWORK 처분 결정 및 자동 재작업 지시서가 생성되었습니다.' : `NCR ${disposition_type} 처분이 완료되었습니다.`,
      ncrId,
      disposition_type,
      workOrderId: createdWorkOrderId,
    });
  } catch (error: any) {
    console.error('[QMS NCRs PATCH Error]', error);
    const status = error?.statusCode || error?.status || 500;
    return NextResponse.json({ error: error.message || 'Server error' }, { status });
  }
}
