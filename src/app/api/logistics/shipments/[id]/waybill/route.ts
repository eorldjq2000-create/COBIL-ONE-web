import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { type RankType } from '@/constants/rankWeight';
import { apiError } from '@/lib/apiErrorResponse';
import { validateOrderBranchPermission } from '@/lib/logistics/executeShipment.parts';
import {
  validateWaybillInput,
  normalizeTrackingNo,
} from '@/lib/logistics/waybill/waybill';
import {
  err,
  assertWaybillStatusAllowed,
  assertNoCrossDuplicate,
  prepareAttachWaybill,
  prepareDeleteWaybill,
} from '@/lib/logistics/waybill/waybillWrite';

async function authorizeRequest(req: NextRequest, id: string) {
  if (!id || typeof id !== 'string' || !id.trim()) {
    throw err('출하 문서 ID가 필요합니다.', 400);
  }
  const auth = await verifyUser(req);
  if (auth.error || !auth.userData) {
    throw err(auth.error || '인증이 필요합니다.', auth.status || 401);
  }
  const { uid, userData } = auth;
  const company_code = userData.company_code;
  const role = userData.role || 'user';
  const branch = userData.branch || '';
  const rank = (userData.rank as RankType) || '사원';

  if (role !== 'master' && role !== 'admin' && !(await checkWritePermission(uid, company_code, 'canManageWarehouse', db))) {
    throw err('물류 창고 관리 권한(canManageWarehouse)이 없습니다.', 403);
  }
  return { uid, company_code, role, branch, rank };
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const caller = await authorizeRequest(req, id);

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: '유효한 JSON 본문이 필요합니다.' }, { status: 400 });
    }

    const validation = validateWaybillInput(body);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error || '입력값이 올바르지 않습니다.' }, { status: 400 });
    }

    const shipmentsCol = db.collection('Companies').doc(caller.company_code).collection('Shipments');
    const shipmentRef = shipmentsCol.doc(id);

    const result = await db.runTransaction(async (tx: any) => {
      const shipSnap = await tx.get(shipmentRef);
      if (!shipSnap.exists) {
        throw err('출하 문서를 찾을 수 없습니다.', 404, 'NOT_FOUND');
      }
      const shipData = shipSnap.data() || {};
      validateOrderBranchPermission(shipData, caller.branch, caller.role, caller.rank);
      assertWaybillStatusAllowed(shipData);

      const prepared = prepareAttachWaybill(
        shipData,
        {
          carrier_code: validation.carrier_code,
          tracking_number: validation.tracking_number,
          boxes: validation.boxes,
        },
        caller.uid
      );

      if (prepared.idempotent) {
        return { idempotent: true, tracking_number: prepared.tracking_number, waybills: prepared.waybills };
      }

      await assertNoCrossDuplicate(tx, shipmentsCol, validation.tracking_number, id);

      tx.set(shipmentRef, prepared.updateData, { merge: true });
      return {
        success: true,
        tracking_number: validation.tracking_number,
        carrier_code: validation.carrier_code,
        waybills: prepared.nextWaybills,
        tracking_status: 'REGISTERED',
      };
    });

    return NextResponse.json(result);
  } catch (caught: any) {
    const s = caught?.status ?? caught?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json(
        { error: caught?.message || '요청 처리 실패', ...(caught?.code ? { code: caught.code } : {}) },
        { status: s }
      );
    }
    return apiError(caught, '운송장 부착 처리 중 서버 오류가 발생했습니다.', 500);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const caller = await authorizeRequest(req, id);

    const rawNo = req.nextUrl.searchParams.get('tracking_number') || req.nextUrl.searchParams.get('number');
    const normalizedNo = normalizeTrackingNo(rawNo);
    if (!normalizedNo) {
      return NextResponse.json({ error: '삭제할 운송장 번호(8~20자 영숫자)가 필요합니다.' }, { status: 400 });
    }

    const shipmentsCol = db.collection('Companies').doc(caller.company_code).collection('Shipments');
    const shipmentRef = shipmentsCol.doc(id);

    const result = await db.runTransaction(async (tx: any) => {
      const shipSnap = await tx.get(shipmentRef);
      if (!shipSnap.exists) {
        throw err('출하 문서를 찾을 수 없습니다.', 404, 'NOT_FOUND');
      }
      const shipData = shipSnap.data() || {};
      validateOrderBranchPermission(shipData, caller.branch, caller.role, caller.rank);
      assertWaybillStatusAllowed(shipData);

      const targetWb = (shipData.waybills || []).find((w: any) => (normalizeTrackingNo(w?.tracking_number) ?? w?.tracking_number?.toUpperCase()) === normalizedNo);
      if (targetWb?.issued_via && targetWb.issued_via !== 'manual') throw err('업체 발행 송장은 발행 취소로 지워야 합니다.', 409, 'USE_ISSUE_CANCEL');

      const prepared = prepareDeleteWaybill(shipData, normalizedNo, caller.uid);
      tx.set(shipmentRef, prepared.updateData, { merge: true });

      return {
        success: true,
        removed: normalizedNo,
        waybills: prepared.nextWaybills,
        tracking_status: prepared.tracking_status,
      };
    });

    return NextResponse.json(result);
  } catch (caught: any) {
    const s = caught?.status ?? caught?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json(
        { error: caught?.message || '요청 처리 실패', ...(caught?.code ? { code: caught.code } : {}) },
        { status: s }
      );
    }
    return apiError(caught, '운송장 삭제 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
