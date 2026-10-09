import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { parseReasonCode } from "@/lib/inventory/reasonCodes";
import { canOverrideNegativeStock, NegativeOverrideForbiddenError, ReasonRequiredError } from "@/lib/inventory/negativeOverride";
import { assertAvailable, QcHoldInsufficientError } from "@/lib/inventory/availableQty";
import { createStockTxBuffer, applyStockChangeInTx } from "@/lib/inventory/applyStockChange";
import { docBranchUid } from "@/lib/branch/docBranch";
import { emitWebhook } from "@/lib/webhooks/emitWebhook";
import { checkInboundCapacity, capacityResponse } from "@/lib/inventory/capacityGuard";

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const { uid, userData: userProfile } = auth;
    const body = await req.json();
    // eslint-disable-next-line no-restricted-syntax -- payload body key fallback compatibility for clients sending companyCode
    const company_code = body.company_code || body.companyCode;
    const { listId, item, type, qty, memo, newUnit, idempotencyKey, reason_code: rawReasonCode, allow_negative } = body;

    const reasonCode = parseReasonCode(rawReasonCode);
    if (reasonCode === 'INVALID') {
      return NextResponse.json({ success: false, error: "INVALID_REASON_CODE" }, { status: 400 });
    }

    if (!company_code || !listId || !item || !idempotencyKey) {
      return NextResponse.json({ success: false, error: "Missing required fields (including idempotencyKey)" }, { status: 400 });
    }
    if (userProfile?.company_code !== company_code) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    // 1. canManageWarehouse 서버 권한 검증 (없으면 403)
    const canManage = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb as any);
    if (!canManage) {
      return NextResponse.json({ success: false, error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
    }

    // 2. 수량 검증: Number 변환 후 1 이상 정수만 허용
    if (qty === undefined || qty === null || typeof qty === 'boolean') {
      return NextResponse.json({ success: false, error: "수량은 1 이상의 정수여야 합니다." }, { status: 400 });
    }
    const parsedQty = typeof qty === 'string' && qty.trim() === '' ? NaN : Number(qty);
    if (!Number.isInteger(parsedQty) || parsedQty < 1) {
      return NextResponse.json({ success: false, error: "수량은 1 이상의 정수여야 합니다." }, { status: 400 });
    }
    const validQty = parsedQty;
    const capCheck = type === 'IN' ? await checkInboundCapacity(adminDb, company_code, listId, [{ itemId: item.item_id, qty: validQty }]) : null;
    const capRes = capacityResponse(capCheck); if (capRes) return capRes;
    const itemRef = adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items").doc(item.item_id);
    const idempotencyRef = adminDb.collection("IdempotencyKeys").doc(idempotencyKey);
    let isDuplicate = false, pendingWebhookId: string | null = null, pendingWebhookData: Record<string, any> | null = null;

    await adminDb.runTransaction(async (transaction: any) => {
      const stockBuffer = createStockTxBuffer();
      pendingWebhookId = null;
      pendingWebhookData = null;
      const idempDoc = await transaction.get(idempotencyRef);
      if (idempDoc.exists) {
        isDuplicate = true;
        return;
      }

      const itemDoc = await transaction.get(itemRef);
      if (!itemDoc.exists) throw new Error("Document does not exist!");

      const itemData = itemDoc.data() || {};
      const currentQty = Number(itemData.quantity || 0);
      let newQty = currentQty;
      let txType = type;
      let diff = validQty;

      let isNegativeOverride = false;
      if (txType) {
        if (txType === "IN") {
          newQty = currentQty + validQty;
        } else if (txType === "OUT") {
          if (Number(itemData.qc_hold_qty || 0) > 0) {
            assertAvailable(itemData, validQty, item.item_name);
          }
          if (currentQty < validQty) {
            if (allow_negative === true) {
              if (!canOverrideNegativeStock(userProfile)) throw new NegativeOverrideForbiddenError();
              if (!reasonCode) throw new ReasonRequiredError();
              isNegativeOverride = true;
            } else {
              throw new Error("INSUFFICIENT_STOCK");
            }
          }
          newQty = currentQty - validQty;
        } else {
          throw new Error("INVALID_TYPE");
        }
      } else {
        newQty = validQty;
        diff = Math.abs(validQty - currentQty);
        txType = validQty > currentQty ? "IN" : (validQty < currentQty ? "OUT" : null);
        if (validQty < currentQty && Number(itemData.qc_hold_qty || 0) > 0) {
          assertAvailable(itemData, diff, item.item_name);
        }
      }

      if (newQty < 0 && !isNegativeOverride) {
        if (allow_negative === true) {
          if (!canOverrideNegativeStock(userProfile)) {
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

      let txLogRef: any = null;
      let itDoc: Record<string, any> | undefined = undefined;

      if (txType && diff > 0) {
        txLogRef = adminDb.collection("Companies").doc(company_code).collection("Inventory_Transactions").doc();
        itDoc = {
          company_code, list_id: listId, item_id: item.item_id, item_name: item.item_name,
          sku_code: item.sku_code || null, type: txType, quantity: Number(diff),
          prev_quantity: Number(currentQty), next_quantity: Number(newQty),
          memo: memo || "관리자 직접 재고수정", created_at: FieldValue.serverTimestamp(),
          created_by: uid || null, manager_name: userProfile?.user_name || null,
        };
        if (reasonCode) itDoc.reason_code = reasonCode;
        if (isNegativeOverride) itDoc.negative_override = true;
        itDoc.branch_uid = docBranchUid({ actor: userProfile });
      }

      const itemExtra: Record<string, any> = {
        updated_at: FieldValue.serverTimestamp(),
        ...(newUnit ? { unit: newUnit } : {}),
      };

      applyStockChangeInTx(transaction, stockBuffer, {
        itemRef,
        item: { ...itemData, item_name: item.item_name || itemData.item_name || "" },
        prevQty: currentQty,
        nextQty: Number(newQty),
        inbound: newQty > currentQty ? { qty: newQty - currentQty, unitCost: null } : undefined,
        itemExtra,
        itRef: txLogRef,
        itDoc,
      });

      if (txLogRef) {
        pendingWebhookId = txLogRef.id;
        pendingWebhookData = {
          id: txLogRef.id, list_id: listId, item_id: item.item_id, sku_code: item.sku_code || null,
          item_name: item.item_name, type: txType, quantity: Number(diff),
          previous_quantity: Number(currentQty), new_quantity: Number(newQty),
          reason_code: reasonCode || null, source: 'desktop',
        };
      }

      transaction.create(idempotencyRef, {
        created_at: FieldValue.serverTimestamp(),
        ttl: new Date(Date.now() + 24 * 60 * 60 * 1000)
      });
    });

    if (isDuplicate) {
      return NextResponse.json({ success: true, message: "Transaction completed successfully (Idempotent replay)" }, { status: 200 });
    }
    if (pendingWebhookId && pendingWebhookData) {
      emitWebhook(company_code, 'inventory.adjusted', pendingWebhookId, pendingWebhookData);
    }
    const warningPayload = capCheck?.over ? { capacity_warning: { capacity: capCheck.capacity, used: capCheck.used, incomingPallets: capCheck.incomingPallets } } : {};
    return NextResponse.json({ success: true, message: "Transaction completed successfully", ...warningPayload }, { status: 200 });
  } catch (caught: unknown) {
    console.error("Inventory Transaction Error:", caught);
    const reason = caught instanceof Error ? caught.message : '';
    if (caught instanceof QcHoldInsufficientError || (caught as { code?: string })?.code === 'QC_HOLD_INSUFFICIENT') {
      return NextResponse.json({ success: false, error: reason, code: "QC_HOLD_INSUFFICIENT" }, { status: 409 });
    }
    if (caught instanceof NegativeOverrideForbiddenError || (caught as any)?.code === 'NEGATIVE_OVERRIDE_FORBIDDEN') {
      return NextResponse.json({ success: false, error: "마이너스 재고 예외 권한이 없습니다.", code: "NEGATIVE_OVERRIDE_FORBIDDEN" }, { status: 403 });
    }
    if (caught instanceof ReasonRequiredError || (caught as any)?.code === 'REASON_REQUIRED') {
      return NextResponse.json({ success: false, error: "마이너스 재고 처리 시 유효한 사유 코드가 필수입니다.", code: "REASON_REQUIRED" }, { status: 400 });
    }
    if (reason === "INSUFFICIENT_STOCK" || reason.includes("재고가 부족합니다")) {
      return NextResponse.json({ success: false, error: "재고가 부족합니다.", code: "INSUFFICIENT_STOCK" }, { status: 400 });
    }
    if (reason === "Document does not exist!") return NextResponse.json({ success: false, error: "해당 품목을 찾을 수 없습니다." }, { status: 404 });
    if (reason === "INVALID_TYPE") return NextResponse.json({ success: false, error: "올바르지 않은 거래 유형입니다." }, { status: 400 });
    return NextResponse.json({ success: false, error: "재고 처리 중 오류가 발생했습니다." }, { status: 500 });
  }
}
