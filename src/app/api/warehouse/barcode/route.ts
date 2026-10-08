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

    // 1. canManageWarehouse 서버 권한 검증 (없으면 403)
    const canWrite = await checkWritePermission(verifiedUid, userCompanyCode, 'canManageWarehouse', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
    }

    const payload = await request.json();
    const {
      listId,
      scannedItem,
      actionType,
      qty,
      memo,
      serialsToAdd,
      selectedSerialsToSubtract,
      userName,
      reason_code: rawReasonCode,
      allow_negative,
    } = payload;

    const reasonCode = parseReasonCode(rawReasonCode);
    if (reasonCode === 'INVALID') {
      return NextResponse.json({ error: "INVALID_REASON_CODE" }, { status: 400 });
    }

    if (!listId || !scannedItem || !actionType) {
      return NextResponse.json({ error: "Bad Request: Missing required parameters" }, { status: 400 });
    }

    if (actionType !== 'add' && actionType !== 'subtract') {
      return NextResponse.json({ error: "Bad Request: Invalid actionType" }, { status: 400 });
    }

    // 2. 수량 검증: Number 변환 후 1 이상 정수만 허용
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
      if (targetSerials.length !== validQty) {
        return NextResponse.json({ error: '시리얼 개수가 수량과 다릅니다.', code: 'SERIAL_COUNT_MISMATCH' }, { status: 400 });
      }
      if (new Set(targetSerials).size !== targetSerials.length) {
        return NextResponse.json({ error: '중복된 시리얼 번호가 있습니다.', code: 'SERIAL_DUPLICATE' }, { status: 400 });
      }
    }
    
    const itemRef = adminDb.collection("Companies").doc(userCompanyCode).collection("Lists").doc(listId).collection("Items").doc(scannedItem.id);
    
    await adminDb.runTransaction(async (transaction) => {
      const stockBuffer = createStockTxBuffer();
      const snap = await transaction.get(itemRef);
      if (!snap.exists) throw new Error("Document missing");
      
      const currentData = snap.data();
      const currentQty = Number(currentData?.quantity || 0);
      
      let isNegativeOverride = false;
      if (actionType === 'subtract') {
        if (Number(currentData?.qc_hold_qty || 0) > 0) {
          assertAvailable(currentData, validQty, scannedItem.item_name);
        }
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
          if (!canOverrideNegativeStock(authResult.userData)) {
            throw new NegativeOverrideForbiddenError();
          }
          if (!reasonCode) {
            throw new ReasonRequiredError();
          }
          isNegativeOverride = true;
        } else {
          throw new Error("INSUFFICIENT_STOCK");
        }
      }

      // Log transaction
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
        item: { ...currentData, item_name: scannedItem.item_name || currentData?.item_name || "" },
        prevQty: currentQty,
        nextQty: Number(newQty),
        inbound: actionType === 'add' ? { qty: validQty, unitCost: null } : undefined,
        itemExtra: { updated_at: FieldValue.serverTimestamp() },
        itRef: txRef,
        itDoc,
      });

      // Write serial numbers status
      if (actionType === 'add' && serialsToAdd) {
        serialsToAdd.forEach((serial: string) => {
          const sDocRef = adminDb.collection("Companies").doc(userCompanyCode).collection("Lists").doc(listId).collection("Items").doc(scannedItem.id).collection("Serials").doc(serial);
          transaction.set(sDocRef, {
            serial_number: serial,
            status: "IN",
            created_at: FieldValue.serverTimestamp(),
            created_by: verifiedUid
          });
        });
      } else if (actionType === 'subtract' && selectedSerialsToSubtract) {
        selectedSerialsToSubtract.forEach((serial: string) => {
          const sDocRef = adminDb.collection("Companies").doc(userCompanyCode).collection("Lists").doc(listId).collection("Items").doc(scannedItem.id).collection("Serials").doc(serial);
          transaction.update(sDocRef, {
            status: "OUT",
            updated_at: FieldValue.serverTimestamp(),
            updated_by: verifiedUid
          });
        });
      }
    });

    return NextResponse.json({ success: true, message: "Transaction completed successfully" });
  } catch (caught: unknown) {
    console.error("Error in POST /api/warehouse/barcode:", caught);
    const reason = caught instanceof Error ? caught.message : '';
    if (caught instanceof QcHoldInsufficientError || (caught as { code?: string })?.code === 'QC_HOLD_INSUFFICIENT') {
      return NextResponse.json({ error: reason, code: "QC_HOLD_INSUFFICIENT" }, { status: 409 });
    }
    if (caught instanceof NegativeOverrideForbiddenError || (caught as any)?.code === 'NEGATIVE_OVERRIDE_FORBIDDEN') {
      return NextResponse.json({ error: "마이너스 재고 예외 권한이 없습니다.", code: "NEGATIVE_OVERRIDE_FORBIDDEN" }, { status: 403 });
    }
    if (caught instanceof ReasonRequiredError || (caught as any)?.code === 'REASON_REQUIRED') {
      return NextResponse.json({ error: "마이너스 재고 처리 시 유효한 사유 코드가 필수입니다.", code: "REASON_REQUIRED" }, { status: 400 });
    }
    if (reason === "INSUFFICIENT_STOCK") return NextResponse.json({ error: "INSUFFICIENT_STOCK", code: "INSUFFICIENT_STOCK" }, { status: 400 });
    if (reason === "Document missing") return NextResponse.json({ error: "해당 품목을 찾을 수 없습니다." }, { status: 404 });
    return NextResponse.json({ error: "재고 처리 중 서버 오류가 발생했습니다." }, { status: 500 });
  }
}
