import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { FieldValue } from "firebase-admin/firestore";
import { checkWritePermission } from "@/utils/permissions";
import { parseReasonCode } from "@/lib/inventory/reasonCodes";
import { canOverrideNegativeStock, NegativeOverrideForbiddenError, ReasonRequiredError } from "@/lib/inventory/negativeOverride";
import { assertAvailable, QcHoldInsufficientError } from "@/lib/inventory/availableQty";
import { apiError } from "@/lib/apiErrorResponse";
import { createStockTxBuffer, applyStockChangeInTx } from "@/lib/inventory/applyStockChange";
import { docBranchUid } from "@/lib/branch/docBranch";
import { emitWebhook } from "@/lib/webhooks/emitWebhook";
import { checkInboundCapacity, capacityResponse } from "@/lib/inventory/capacityGuard";
import { readLotOutCtx, lotPlanFromBody, assertLotsAllowed } from "@/lib/inventory/lots/wireLotOut";
import { withLotMismatchMark } from "@/lib/inventory/lots/lotMismatch";

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const verifiedUid = authResult.uid;
    const company_code = authResult.userData.company_code;
    const userName = authResult.userData.user_name || authResult.userData.name || "담당자";

    if (!company_code) {
      return NextResponse.json({ error: "회사 코드가 없습니다." }, { status: 400 });
    }

    const adminDb = getAdminDb();

    // 재고 조정은 canManageWarehouse 필수 — 매트릭스 기반 서버 검증
    const canWrite = await checkWritePermission(verifiedUid, company_code, 'canManageWarehouse', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
    }

    const body = await request.json();
    const { listId, materialCode, qty, type, reason_code: rawReasonCode, allow_negative, lots } = body;
    const lotPlan = lotPlanFromBody(lots, body);

    const reasonCode = parseReasonCode(rawReasonCode);
    if (reasonCode === 'INVALID') {
      return NextResponse.json({ error: "INVALID_REASON_CODE" }, { status: 400 });
    }

    if (!listId || !materialCode || qty === undefined || (type !== "IN" && type !== "OUT")) {
      return NextResponse.json({ error: "올바르지 않은 파라미터입니다." }, { status: 400 });
    }

    const adjustQty = Number(qty);
    if (isNaN(adjustQty) || adjustQty <= 0) {
      return NextResponse.json({ error: "수량은 0보다 커야 합니다." }, { status: 400 });
    }

    const capCheck = type === "IN" ? await checkInboundCapacity(adminDb, company_code, listId, [{ itemId: materialCode, qty: adjustQty }]) : null;
    const capRes = capacityResponse(capCheck); if (capRes) return capRes;

    let pendingAdjustId: string | null = null, pendingAdjustData: Record<string, any> | null = null;
    const mismatchCtx = { db: adminDb, cc: company_code, listId, itemId: '' };
    await withLotMismatchMark(async () => {
      await adminDb.runTransaction(async (transaction) => {
        const stockBuffer = createStockTxBuffer();
        pendingAdjustId = null;
        pendingAdjustData = null;
      const itemsRef = adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items");
      const q = itemsRef.where("sku_code", "==", materialCode).limit(1);
      const querySnap = await transaction.get(q);

      if (querySnap.empty) {
        throw new Error("NOT_FOUND");
      }

      const itemDoc = querySnap.docs[0];
      const itemRef = itemDoc.ref;
      const itemData = itemDoc.data();
      mismatchCtx.itemId = itemDoc.id;
      assertLotsAllowed(itemData, lots);

      const currentQty = Number(itemData.quantity || 0);

      let isNegativeOverride = false;
      if (type === "OUT") {
        if (Number(itemData?.qc_hold_qty || 0) > 0) {
          assertAvailable(itemData, adjustQty, itemData.item_name || materialCode);
        }
        if (currentQty < adjustQty) {
          if (allow_negative === true) {
            if (!canOverrideNegativeStock(authResult.userData)) throw new NegativeOverrideForbiddenError();
            if (!reasonCode) throw new ReasonRequiredError();
            isNegativeOverride = true;
          } else {
            throw new Error(`[음수 재고 방지 차단] 현재 재고(${currentQty}개)보다 출고 요청 수량(${adjustQty}개)이 큽니다.`);
          }
        }
      }

      const newQty = type === "IN" ? currentQty + adjustQty : currentQty - adjustQty;
      const lotCtx = type === 'OUT' ? await readLotOutCtx(transaction, adminDb, company_code, listId, itemDoc.id, itemData) : undefined;

      const txRef = adminDb.collection("Companies").doc(company_code).collection("Inventory_Transactions").doc();
      const itDoc: Record<string, any> = {
        company_code: company_code,
        item_id: itemDoc.id,
        item_name: itemData.item_name || materialCode,
        list_id: listId,
        type: type,
        quantity: adjustQty,
        previous_quantity: currentQty,
        new_quantity: newQty,
        created_at: FieldValue.serverTimestamp(),
        created_by: verifiedUid,
        user_name: userName,
        memo: "모바일 현장 입출고",
      };
      if (reasonCode) {
        itDoc.reason_code = reasonCode;
      }
      if (isNegativeOverride) {
        itDoc.negative_override = true;
      }
      itDoc.branch_uid = docBranchUid({ actor: authResult.userData });

      applyStockChangeInTx(transaction, stockBuffer, {
        itemRef,
        item: { ...itemData, item_name: itemData.item_name || materialCode },
        prevQty: currentQty,
        nextQty: newQty,
        inbound: type === "IN" ? { qty: adjustQty, unitCost: null } : undefined,
        itemExtra: { updated_at: FieldValue.serverTimestamp() },
        itRef: txRef,
        itDoc,
        ...(type === 'OUT' ? {
          lotPurpose: 'ADJUST',
          lotPlan,
          lotCtx,
          actor: { uid: verifiedUid, role: authResult.userData.role || 'staff' },
        } : {}),
      });
      pendingAdjustId = txRef.id;
      pendingAdjustData = {
        id: txRef.id,
        list_id: listId,
        item_id: itemDoc.id,
        sku_code: itemData.sku_code || materialCode || null,
        item_name: itemData.item_name || materialCode,
        type,
        quantity: adjustQty,
        previous_quantity: currentQty,
        new_quantity: newQty,
        reason_code: reasonCode || null,
        source: 'mobile',
      };
    });
  }, mismatchCtx);

    if (pendingAdjustId && pendingAdjustData) {
      emitWebhook(company_code, 'inventory.adjusted', pendingAdjustId, pendingAdjustData);
    }

    const warningPayload = capCheck?.over ? { capacity_warning: { capacity: capCheck.capacity, used: capCheck.used, incomingPallets: capCheck.incomingPallets } } : {};
    return NextResponse.json({ success: true, ...warningPayload }, { status: 200 });
  } catch (error: any) {
    console.error("Stock Adjust API Error:", error);
    if (error instanceof QcHoldInsufficientError) {
      return NextResponse.json({ error: error.publicMessage, code: 'QC_HOLD_INSUFFICIENT' }, { status: 409 });
    }
    if (error.message === "NOT_FOUND") {
      return NextResponse.json({ error: "해당 창고에 등록된 자재를 찾을 수 없습니다." }, { status: 404 });
    }
    if (error instanceof NegativeOverrideForbiddenError || error.code === 'NEGATIVE_OVERRIDE_FORBIDDEN') {
      return NextResponse.json({ error: error.message, code: "NEGATIVE_OVERRIDE_FORBIDDEN" }, { status: 403 });
    }
    if (error instanceof ReasonRequiredError || error.code === 'REASON_REQUIRED') {
      return NextResponse.json({ error: error.message, code: "REASON_REQUIRED" }, { status: 400 });
    }
    if (error.message && error.message.includes("[음수 재고 방지 차단]")) {
      return NextResponse.json({ error: error.message, code: "INSUFFICIENT_STOCK" }, { status: 400 });
    }
    return apiError(error, "재고 처리 중 서버 오류가 발생했습니다.", 500);
  }
}

