export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { judgeBySpec } from '@/lib/qms/judgeBySpec';
import { generateDocNumber } from '@/lib/counters/docCounters';
import type { QmsSpec } from '@/lib/qms/qmsSpecTypes';
import { getItemRefFromLot, adjustQcHoldInTx } from '@/lib/qms/qcHoldSync';
import { apiError } from '@/lib/apiErrorResponse';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const company_code = authResult.userData?.company_code, uid = authResult.uid || authResult.userData?.uid, user_name = authResult.userData?.user_name;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    const d = await qmsDenied(authResult.uid, authResult.userData, 'write');
    if (d) return d;

    const { id: inspectionId } = await params;
    const body = await req.json();
    const { spec_id, samples, notes } = body;

    if (!spec_id || typeof spec_id !== 'string') {
      return NextResponse.json({ error: '검사 기준서 ID(spec_id)는 필수입니다.' }, { status: 400 });
    }
    if (!Array.isArray(samples)) {
      return NextResponse.json({ error: '측정 시료 데이터(samples)는 배열이어야 합니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const inspRef = companyRef.collection('qms_inspection_results').doc(inspectionId);
    const specRef = companyRef.collection('qms_specs').doc(spec_id);

    const txResult = await adminDb.runTransaction(async (tx) => {
      // 1. 검사 문서 조회
      const inspSnap = await tx.get(inspRef);
      if (!inspSnap.exists) {
        throw Object.assign(new Error('검사 문서를 찾을 수 없습니다.'), { status: 404 });
      }
      const inspData = inspSnap.data()!;
      if (inspData.status !== 'PENDING_INSPECTION') {
        throw Object.assign(new Error('이미 검사가 완료되었거나 검사 대기 상태가 아닙니다.'), {
          status: 409,
          code: 'ALREADY_INSPECTED',
        });
      }

      // 2. 기준서 조회 및 검증
      const specSnap = await tx.get(specRef);
      if (!specSnap.exists) {
        throw Object.assign(new Error('검사 기준서를 찾을 수 없습니다.'), { status: 404, code: 'SPEC_NOT_FOUND' });
      }
      const specData = { id: specSnap.id, ...specSnap.data() } as QmsSpec;
      if (!specData.active) {
        if (specData.superseded_by) {
          throw Object.assign(new Error('해당 기준서는 개정되었습니다. 최신 기준서로 다시 시도해 주세요.'), {
            status: 409,
            code: 'SPEC_SUPERSEDED',
            active_spec_id: specData.superseded_by,
          });
        }
        throw Object.assign(new Error('해당 기준서는 비활성화된 상태입니다.'), { status: 409, code: 'SPEC_INACTIVE' });
      }

      const inspItemKey = String(inspData.item?.item_id || inspData.item?.sku_code || inspData.item_code || '');
      const isItemMatched = specData.item_key === inspItemKey || specData.match_keys?.includes(inspItemKey);
      if (!isItemMatched) {
        throw Object.assign(new Error('품목이 기준서의 품목과 일치하지 않습니다.'), { status: 400, code: 'SPEC_ITEM_MISMATCH' });
      }
      if (inspData.inspection_type && inspData.inspection_type !== specData.inspection_type) {
        throw Object.assign(new Error('검사 유형이 기준서의 검사 유형과 일치하지 않습니다.'), { status: 400, code: 'SPEC_TYPE_MISMATCH' });
      }

      // 3. LOT 조회
      const lotId = inspData.lot_id;
      const lotNumber = inspData.lot?.lot_number;
      let lotRef: FirebaseFirestore.DocumentReference | null = null;
      let lotSnapDoc: FirebaseFirestore.DocumentSnapshot | null = null;

      if (lotId) {
        lotRef = companyRef.collection('InventoryLots').doc(lotId);
        lotSnapDoc = await tx.get(lotRef);
      } else if (lotNumber) {
        const lotQuerySnap = await tx.get(companyRef.collection('InventoryLots').where('lot_number', '==', lotNumber).limit(1));
        if (!lotQuerySnap.empty) {
          lotSnapDoc = lotQuerySnap.docs[0];
          lotRef = lotSnapDoc.ref;
        }
      }

      const lotSize = Number(inspData.lot_size);
      if (!Number.isInteger(lotSize) || lotSize < 1) {
        throw Object.assign(new Error('검사 문서의 로트 수량(lot_size)이 1 이상의 정수가 아닙니다.'), { status: 400, code: 'INVALID_INPUT' });
      }
      let itemRef: FirebaseFirestore.DocumentReference | null = null;
      let currentItemHold = 0;
      if (lotSnapDoc && lotSnapDoc.exists) {
        const lotData = lotSnapDoc.data()!;
        const lotTotalQty = Number(lotData.quantity ?? lotData.current_qty ?? 0);
        if (lotSize > lotTotalQty) {
          throw Object.assign(new Error('검사 수량이 전체 LOT 수량을 초과합니다.'), { status: 409, code: 'LOT_SIZE_EXCEEDS_LOT' });
        }
        itemRef = getItemRefFromLot(companyRef, lotData);
        if (itemRef) {
          const itemSnap = await tx.get(itemRef);
          if (itemSnap.exists) currentItemHold = Number(itemSnap.data()?.qc_hold_qty || 0);
        }
      }

      // 4. 판정 계산
      const judgeRes = judgeBySpec(specData, samples, lotSize);

      // 5. 보류 채번 (FAIL인 경우)
      let holdDocNo: string | null = null;
      if (judgeRes.judgment === 'FAIL') {
        holdDocNo = await generateDocNumber({
          company_code,
          prefix: 'HOLD',
          transaction: tx,
        });
      }

      // 6. 쓰기 단계
      const nowIso = new Date().toISOString();
      const recordedLotId = lotRef?.id || inspData.lot_id || null;
      tx.update(inspRef, {
        status: judgeRes.status, judgment: judgeRes.judgment,
        effective_judgment: judgeRes.effective_judgment, defect_count: judgeRes.defect_count,
        lot_id: recordedLotId, spec_id: specData.id, spec_version: specData.version,
        spec_snapshot: { aql_level: specData.aql_level, aql_value: specData.aql_value, items: specData.items },
        samples, item_summary: judgeRes.item_summary,
        inspector_id: uid, inspector_name: user_name || '검사원',
        inspected_at: nowIso, updated_at: nowIso, notes: notes || inspData.notes || '',
      });

      if (lotRef && lotSnapDoc && lotSnapDoc.exists) {
        const lotData = lotSnapDoc.data()!;
        if (judgeRes.judgment === 'PASS') {
          if (lotData.quality_status === 'PENDING_INSPECTION') {
            tx.update(lotRef, { quality_status: 'RELEASED', updated_at: nowIso });
            const pendingQty = Number(lotData.quantity ?? lotData.current_qty ?? 0);
            if (itemRef && pendingQty > 0) adjustQcHoldInTx(tx, itemRef, -pendingQty, currentItemHold);
          }
        } else if (judgeRes.judgment === 'FAIL' && holdDocNo) {
          const lotQty = Number(lotData.quantity ?? lotData.current_qty ?? 0);
          const currentHoldQty = Number(lotData.hold_qty ?? 0);
          const neededHoldQty = Math.max(0, lotQty - currentHoldQty);

          if (neededHoldQty > 0) {
            tx.set(lotRef.collection('holds').doc(), {
              hold_number: holdDocNo, lot_id: lotRef.id, hold_qty: neededHoldQty,
              reason: '품질 검사 불합격', inspection_id: inspectionId, status: 'HELD',
              source: 'INSPECTION', created_by: uid, created_by_name: user_name || '검사원',
              created_at: nowIso,
            });
            tx.update(lotRef, { hold_qty: currentHoldQty + neededHoldQty, quality_status: 'HELD', updated_at: nowIso });
            if (lotData.quality_status !== 'PENDING_INSPECTION' && itemRef) {
              adjustQcHoldInTx(tx, itemRef, neededHoldQty, currentItemHold);
            }
          }
        }
      }

      return {
        inspectionId,
        judgment: judgeRes.judgment,
        status: judgeRes.status,
        defect_count: judgeRes.defect_count,
        item_summary: judgeRes.item_summary,
      };
    });

    return NextResponse.json({ success: true, ...txResult });
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string; active_spec_id?: string; details?: unknown };
    const status = err.status && Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 500;
    if (status < 500) {
      return NextResponse.json({ error: err.message || 'Server error', code: err.code, active_spec_id: err.active_spec_id, details: err.details }, { status });
    }
    return apiError(error, 'Server error');
  }
}
