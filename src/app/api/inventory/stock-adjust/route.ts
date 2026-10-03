import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { FieldValue } from "firebase-admin/firestore";
import { checkWritePermission } from "@/utils/permissions";
import { parseReasonCode } from "@/lib/inventory/reasonCodes";
import { canOverrideNegativeStock, NegativeOverrideForbiddenError, ReasonRequiredError } from "@/lib/inventory/negativeOverride";
import { assertAvailable, QcHoldInsufficientError } from "@/lib/inventory/availableQty";

function calculateStatus(quantity: number, safetyStock: number): "정상" | "부족" | "품절" {
  if (quantity <= 0) return "품절";
  if (quantity < safetyStock) return "부족";
  return "정상";
}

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
    const { listId, materialCode, qty, type, reason_code: rawReasonCode, allow_negative } = body;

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

    await adminDb.runTransaction(async (transaction) => {
      const itemsRef = adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items");
      const q = itemsRef.where("sku_code", "==", materialCode).limit(1);
      const querySnap = await transaction.get(q);

      if (querySnap.empty) {
        throw new Error("NOT_FOUND");
      }

      const itemDoc = querySnap.docs[0];
      const itemRef = itemDoc.ref;
      const itemData = itemDoc.data();

      const currentQty = Number(itemData.quantity || 0);
      const safetyStock = Number(itemData.safety_stock ?? 10);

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
      const newStatus = calculateStatus(newQty, safetyStock);

      transaction.update(itemRef, {
        quantity: newQty,
        status: newStatus,
        updated_at: FieldValue.serverTimestamp()
      });

      const txRef = adminDb.collection("Companies").doc(company_code).collection("Inventory_Transactions").doc();
      const txPayload: Record<string, any> = {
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
        memo: "모바일 현장 입출고"
      };
      if (reasonCode) {
        txPayload.reason_code = reasonCode;
      }
      if (isNegativeOverride) {
        txPayload.negative_override = true;
      }
      transaction.set(txRef, txPayload);
    });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error("Stock Adjust API Error:", error);
    if (error instanceof QcHoldInsufficientError || error?.code === 'QC_HOLD_INSUFFICIENT' || error?.status === 409) {
      return NextResponse.json({ error: error.message, code: 'QC_HOLD_INSUFFICIENT' }, { status: 409 });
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
    return NextResponse.json({ error: "재고 처리 중 서버 오류가 발생했습니다." }, { status: 500 });
  }
}

