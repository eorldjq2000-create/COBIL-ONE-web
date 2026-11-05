import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { FieldValue } from "firebase-admin/firestore";
import { checkWritePermission } from "@/utils/permissions";
import { parseReasonCode } from "@/lib/inventory/reasonCodes";
import { canOverrideNegativeStock, NegativeOverrideForbiddenError, ReasonRequiredError } from "@/lib/inventory/negativeOverride";
import { assertAvailable, QcHoldInsufficientError } from "@/lib/inventory/availableQty";
import { createStockTxBuffer, applyStockChangeInTx } from "@/lib/inventory/applyStockChange";
import { docBranchUid } from "@/lib/branch/docBranch";
import { readLotOutCtx, lotPlanFromBody, assertLotsAllowed } from "@/lib/inventory/lots/wireLotOut";
import { withLotMismatchMark } from "@/lib/inventory/lots/lotMismatch";
import { checkInboundCapacity, capacityResponse } from "@/lib/inventory/capacityGuard";
import { isSerialItem, isSerialItemInTx } from "@/lib/inventory/serials/isSerialItem";
import { assertSerialStatesInTx, applySerialWritesInTx, SerialStateError, SerialRequiredError } from "./serialState";

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const verifiedUid = authResult.uid;
    const userCompanyCode = authResult.userData.company_code;
    if (!userCompanyCode) {
      return NextResponse.json({ error: "Forbidden: No company code found for user" }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(verifiedUid, userCompanyCode, 'canManageWarehouse', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
    }

    const payload = await request.json();
    const {
      listId, scannedItem, actionType, qty, memo, serialsToAdd,
      selectedSerialsToSubtract, userName, reason_code: rawReasonCode, allow_negative, lots,
    } = payload;

    const reasonCode = parseReasonCode(rawReasonCode);
    if (reasonCode === 'INVALID') return NextResponse.json({ error: "INVALID_REASON_CODE" }, { status: 400 });
    if (!listId || !scannedItem || !actionType) return NextResponse.json({ error: "Bad Request: Missing required parameters" }, { status: 400 });
    if (actionType !== 'add' && actionType !== 'subtract') return NextResponse.json({ error: "Bad Request: Invalid actionType" }, { status: 400 });

    if (qty === undefined || qty === null || typeof qty === 'boolean') {
      return NextResponse.json({ error: "수량은 1 이상의 정수여야 합니다." }, { status: 400 });
    }
    const parsedQty = typeof qty === 'string' && qty.trim() === '' ? NaN : Number(qty);
    if (!Number.isInteger(parsedQty) || parsedQty < 1) {
      return NextResponse.json({ error: "수량은 1 이상의 정수여야 합니다." }, { status: 400 });
    }
    const validQty = parsedQty;

    const targetSerials = actionType === 'add' ? serialsToAdd : selectedSerialsToSubtract;
    if (Array.isArray(targetSerials)) {
      if (targetSerials.length !== validQty) return NextResponse.json({ error: '시리얼 개수가 수량과 다릅니다.', code: 'SERIAL_COUNT_MISMATCH' }, { status: 400 });
      if (new Set(targetSerials).size !== targetSerials.length) return NextResponse.json({ error: '중복된 시리얼 번호가 있습니다.', code: 'SERIAL_DUPLICATE' }, { status: 400 });
    }

    const capCheck = actionType === 'add'
      ? await checkInboundCapacity(adminDb, userCompanyCode, listId, [{ itemId: scannedItem.id, qty: validQty }])
      : null;
    const capRes = capacityResponse(capCheck);
    if (capRes) return capRes;

    const isSub = actionType === 'subtract';
    const lotPlan = lotPlanFromBody(lots, payload);
    const itemRef = adminDb.collection("Companies").doc(userCompanyCode).collection("Lists").doc(listId).collection("Items").doc(scannedItem.id);
    const mismatchCtx = { db: adminDb, cc: userCompanyCode, listId, itemId: scannedItem.id };

    await withLotMismatchMark(async () => {
      await adminDb.runTransaction(async (transaction) => {
        const stockBuffer = createStockTxBuffer();
        const snap = await transaction.get(itemRef);
        if (!snap.exists) throw new Error("Document missing");

        const currentData = snap.data();
        assertLotsAllowed(currentData, lots);
        const currentQty = Number(currentData?.quantity || 0);

        const isItemSerialManaged =
          (await isSerialItemInTx(transaction, itemRef, currentData)) ||
          isSerialItem(scannedItem);

        if (isSub && isItemSerialManaged) {
          if (!Array.isArray(selectedSerialsToSubtract) || selectedSerialsToSubtract.length === 0) {
            throw new SerialRequiredError('시리얼 관리 품목은 출고 시리얼 목록이 필수입니다.');
          }
          if (selectedSerialsToSubtract.length !== validQty) {
            throw new SerialRequiredError('시리얼 개수가 수량과 다릅니다.');
          }
        }

        let isNegativeOverride = false;
        if (isSub) {
          if (Number(currentData?.qc_hold_qty || 0) > 0) assertAvailable(currentData, validQty, scannedItem.item_name);
          if (validQty > currentQty) {
            if (allow_negative === true) {
              if (!canOverrideNegativeStock(authResult.userData)) throw new NegativeOverrideForbiddenError();
              if (!reasonCode) throw new ReasonRequiredError();
              isNegativeOverride = true;
            } else {
              throw new Error("INSUFFICIENT_STOCK");
            }
          }
        }

        const newQty = actionType === 'add' ? currentQty + validQty : currentQty - validQty;
        if (newQty < 0 && !isNegativeOverride) {
          if (allow_negative === true) {
            if (!canOverrideNegativeStock(authResult.userData)) throw new NegativeOverrideForbiddenError();
            if (!reasonCode) throw new ReasonRequiredError();
            isNegativeOverride = true;
          } else {
            throw new Error("INSUFFICIENT_STOCK");
          }
        }

        const lotCtx = isSub ? await readLotOutCtx(transaction, adminDb, userCompanyCode, listId, scannedItem.id, currentData) : undefined;
        await assertSerialStatesInTx(transaction, adminDb, userCompanyCode, listId, scannedItem.id, actionType, targetSerials);

        const txRef = adminDb.collection("Companies").doc(userCompanyCode).collection("Inventory_Transactions").doc();
        const itDoc: Record<string, any> = {
          company_code: userCompanyCode,
          item_id: scannedItem.id,
          item_name: scannedItem.item_name,
          list_id: listId,
          type: actionType === 'add' ? 'IN' : 'OUT',
          quantity: Number(validQty),
          previous_quantity: Number(currentQty),
          new_quantity: Number(newQty),
          created_at: FieldValue.serverTimestamp(),
          created_by: verifiedUid,
          user_name: userName || "Unknown",
          memo: memo?.trim() || null,
          serials: actionType === 'add' ? (serialsToAdd || []) : (selectedSerialsToSubtract || []),
          ...(reasonCode ? { reason_code: reasonCode } : {}),
          ...(isNegativeOverride ? { negative_override: true } : {}),
          branch_uid: docBranchUid({ actor: authResult.userData }),
        };

        applyStockChangeInTx(transaction, stockBuffer, {
          itemRef,
          item: { ...currentData, item_name: scannedItem.item_name || currentData?.item_name || "" },
          prevQty: currentQty,
          nextQty: Number(newQty),
          inbound: actionType === 'add' ? { qty: validQty, unitCost: null } : undefined,
          itemExtra: { updated_at: FieldValue.serverTimestamp() },
          itRef: txRef,
          itDoc,
          ...(isSub ? {
            lotPurpose: 'BARCODE_OUT',
            lotPlan,
            lotCtx,
            actor: { uid: verifiedUid, role: authResult.userData.role || 'staff' },
          } : {}),
        });

        applySerialWritesInTx(transaction, adminDb, userCompanyCode, listId, scannedItem.id, actionType, verifiedUid, FieldValue.serverTimestamp(), targetSerials);
      });
    }, mismatchCtx);

    return NextResponse.json({ success: true, message: "Transaction completed successfully" });
  } catch (caught: unknown) {
    console.error("Error in POST /api/warehouse/barcode:", caught);
    const reason = caught instanceof Error ? caught.message : '';
    if (caught instanceof SerialRequiredError || (caught as any)?.code === 'SERIALS_REQUIRED') {
      return NextResponse.json({ error: (caught as Error).message || 'SERIALS_REQUIRED', code: 'SERIALS_REQUIRED' }, { status: 400 });
    }
    if (caught instanceof SerialStateError || (caught as any)?.code === 'SERIAL_ALREADY_IN' || (caught as any)?.code === 'SERIAL_NOT_IN_STOCK' || (caught as any)?.code === 'SERIAL_WRONG_WAREHOUSE') {
      const code = (caught as any).code || 'SERIAL_STATE_ERROR';
      const msg = (caught as Error).message || code;
      return NextResponse.json({ error: msg, code }, { status: 409 });
    }
    if (caught instanceof QcHoldInsufficientError || (caught as { code?: string })?.code === 'QC_HOLD_INSUFFICIENT') {
      return NextResponse.json({ error: reason, code: "QC_HOLD_INSUFFICIENT" }, { status: 409 });
    }
    if (caught instanceof NegativeOverrideForbiddenError || (caught as any)?.code === 'NEGATIVE_OVERRIDE_FORBIDDEN') {
      return NextResponse.json({ error: "마이너스 재고 예외 권한이 없습니다.", code: "NEGATIVE_OVERRIDE_FORBIDDEN" }, { status: 403 });
    }
    if (caught instanceof ReasonRequiredError || (caught as any)?.code === 'REASON_REQUIRED') {
      return NextResponse.json({ error: "마이너스 재고 처리 시 유효한 사유 코드가 필수입니다.", code: "REASON_REQUIRED" }, { status: 400 });
    }
    if ((caught as any)?.name === 'LotGuardError' || ((caught as any)?.code && String((caught as any).code).startsWith('LOT_'))) {
      const code = (caught as any).code || 'LOT_ERROR';
      return NextResponse.json({ error: code, code }, { status: (caught as any).status || 409 });
    }
    if (reason === "INSUFFICIENT_STOCK") return NextResponse.json({ error: "INSUFFICIENT_STOCK", code: "INSUFFICIENT_STOCK" }, { status: 400 });
    if (reason === "Document missing") return NextResponse.json({ error: "해당 품목을 찾을 수 없습니다." }, { status: 404 });
    return NextResponse.json({ error: "재고 처리 중 서버 오류가 발생했습니다." }, { status: 500 });
  }
}
