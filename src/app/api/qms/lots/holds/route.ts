export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { listHeldLots } from './listHeldLots';
import { checkViewPermission, checkWritePermission } from '@/utils/permissions/serverPermissions';
import { getItemRefFromLot, adjustQcHoldInTx } from '@/lib/qms/qcHoldSync';

// POST /api/qms/lots/holds - LOT 보류/해제 트랜잭션 처리
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const { company_code, role, uid, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'qms', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }
    if (role !== 'master' && role !== 'admin' && !(await checkWritePermission(authResult.uid, company_code, 'canWriteProduction', getAdminDb()))) {
      return NextResponse.json({ error: '품질 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json();
    const {
      lot_id,
      hold_qty = 1,
      reason,
      ncr_id,
      action = 'HOLD',
      hold_id,
    } = body;

    if (!lot_id) {
      return NextResponse.json({ error: 'lot_id는 필수 항목입니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const lotRef = companyRef.collection('InventoryLots').doc(lot_id);

    const result = await adminDb.runTransaction(async (tx) => {
      const lotSnap = await tx.get(lotRef);
      if (!lotSnap.exists) {
        throw new Error(`Target LOT (${lot_id}) does not exist`);
      }

      const lotData = lotSnap.data()!;
      const currentQuantity = Number(lotData.quantity || lotData.current_qty || 0);
      const currentHoldQty = Number(lotData.hold_qty || 0);
      const itemRef = getItemRefFromLot(companyRef, lotData);
      let currentItemHold = 0;
      if (itemRef) {
        const itemSnap = await tx.get(itemRef);
        if (itemSnap.exists) currentItemHold = Number(itemSnap.data()?.qc_hold_qty || 0);
      }

      if (action === 'HOLD') {
        const numHoldQty = Number(hold_qty);
        if (isNaN(numHoldQty) || numHoldQty <= 0) {
          throw new Error('보류 수량(hold_qty)은 0보다 커야 합니다.');
        }

        if (currentHoldQty + numHoldQty > currentQuantity) {
          throw new Error(`보류 수량(${currentHoldQty + numHoldQty})이 전체 LOT 수량(${currentQuantity})을 초과할 수 없습니다.`);
        }

        const holdDocNo = await generateDocNumber({
          company_code: company_code,
          prefix: 'HOLD',
          transaction: tx,
        });

        const holdRef = lotRef.collection('holds').doc();
        tx.set(holdRef, {
          hold_number: holdDocNo, lot_id, hold_qty: numHoldQty, reason: reason || '',
          ncr_id: ncr_id || null, status: 'HELD', created_by: uid,
          created_by_name: user_name || '담당자', created_at: new Date().toISOString(),
        });

        const newHoldQty = currentHoldQty + numHoldQty;
        tx.update(lotRef, { hold_qty: newHoldQty, quality_status: 'HELD', updated_at: new Date().toISOString() });
        if (itemRef) adjustQcHoldInTx(tx, itemRef, numHoldQty, currentItemHold);

        return {
          action: 'HOLD',
          hold_id: holdRef.id,
          hold_number: holdDocNo,
          new_hold_qty: newHoldQty,
          quality_status: 'HELD',
        };
      } else if (action === 'RELEASE') {
        if (!hold_id) {
          throw new Error('RELEASE 액션 수행 시 hold_id는 필수 항목입니다.');
        }

        const holdRef = lotRef.collection('holds').doc(hold_id);
        const holdSnap = await tx.get(holdRef);

        if (!holdSnap.exists) {
          throw new Error(`보류 기록(${hold_id})을 찾을 수 없습니다.`);
        }

        const holdData = holdSnap.data()!;
        if (holdData.status === 'RELEASED') {
          throw new Error('이미 해제 처리된 보류 건입니다.');
        }

        const releasedQty = Number(holdData.hold_qty || 0);
        const newHoldQty = Math.max(0, currentHoldQty - releasedQty);
        const newQualityStatus = newHoldQty === 0 ? 'RELEASED' : 'HELD';
        const nowIso = new Date().toISOString();

        tx.update(holdRef, {
          status: 'RELEASED', released_by: uid, released_by_name: user_name || '담당자',
          released_at: nowIso,
        });

        tx.update(lotRef, {
          hold_qty: newHoldQty, quality_status: newQualityStatus, updated_at: nowIso,
        });

        if (itemRef && releasedQty > 0) adjustQcHoldInTx(tx, itemRef, -releasedQty, currentItemHold);

        return {
          action: 'RELEASE',
          hold_id,
          new_hold_qty: newHoldQty,
          quality_status: newQualityStatus,
        };
      } else {
        throw new Error(`지원하지 않는 액션입니다: ${action}`);
      }
    });

    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    if (error?.message && (error.message.includes('보류 수량') || error.message.includes('hold_qty') || error.message.includes('Target LOT') || error.message.includes('RELEASE') || error.message.includes('초과할 수 없습니다'))) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return apiError(error, 'LOT 보류 처리 중 오류가 발생했습니다.', 500);
  }
}

// GET /api/qms/lots/holds - LOT 보류 목록 조회
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const { company_code, role } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'qms', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }
    if (!(await checkViewPermission(authResult.uid, company_code, 'canViewProduction', getAdminDb(), authResult.userData))) {
      return NextResponse.json({ error: '품질 권한이 없습니다.' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const items = await listHeldLots(adminDb, company_code);
    return NextResponse.json({ success: true, items });
  } catch (error: any) {
    return apiError(error, 'LOT 보류 목록 조회 중 오류가 발생했습니다.', 500);
  }
}

