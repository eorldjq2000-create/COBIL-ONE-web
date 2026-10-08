import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { updateInventoryItem } from "@/services/inventory/itemUpdate";
import { validateItemCreate, buildCreatedItemPayload } from "@/services/inventory/itemCreate";
import { docBranchUid } from "@/lib/branch/docBranch";
import { readLocationForItem, applyLocation } from "@/services/inventory/itemLocation";
import { createStockTxBuffer, applyStockChangeInTx } from "@/lib/inventory/applyStockChange";

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const uid = auth.uid;
    const userData = auth.userData;

    const body = await req.json();
    const { company_code, listId, folderId, branch_uid: _clientBranchUid, ...rawItemData } = body;

    if (!company_code || !listId || !folderId || !rawItemData.item_name) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    if (userData.company_code !== company_code) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    // 품목 등록/수정은 canManageWarehouse 필수 — 매트릭스 기반 서버 검증
    const canWrite = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
    if (!canWrite) {
      return NextResponse.json({ success: false, error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
    }

    const validated = validateItemCreate(rawItemData);
    const itemPayload = buildCreatedItemPayload(rawItemData, validated, {
      company_code,
      folder_id: folderId,
    });

    if (typeof rawItemData.location_id === 'string' && rawItemData.location_id.trim() !== '') {
      const loc = await readLocationForItem(null, adminDb, company_code, listId, rawItemData.location_id.trim(), userData);
      applyLocation(itemPayload, loc);
    }

    const trimmedSku = typeof rawItemData.sku_code === 'string' ? rawItemData.sku_code.trim() : '';
    if (trimmedSku !== '') {
      const existing = await adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items").where("sku_code", "==", trimmedSku).limit(2).get();
      if (existing.docs.some((d: any) => d.data()?.is_deleted !== true)) {
        return NextResponse.json({ success: false, error: '같은 창고에 같은 SKU 품목이 있습니다.', code: 'SKU_DUPLICATE' }, { status: 409 });
      }
    }

    const batch = adminDb.batch();
    const stockBuffer = createStockTxBuffer();
    const docRef = adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items").doc();
    const userName = userData.user_name || userData.name || userData.email || "시스템 사용자";

    const initQty = validated.quantity;
    const hasInitQty = initQty > 0;
    const txRef = hasInitQty
      ? adminDb.collection("Companies").doc(company_code).collection("Inventory_Transactions").doc()
      : undefined;

    let itDoc: Record<string, unknown> | undefined;
    if (hasInitQty) {
      const now = new Date();
      const kstDate = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const kstMonth = kstDate.slice(0, 7);

      itDoc = {
        company_code,
        branch_id: userData.branch || "공통",
        list_id: listId,
        folder_id: folderId,
        item_id: docRef.id,
        item_name: rawItemData.item_name,
        sku_code: rawItemData.sku_code || "",
        type: "IN",
        quantity: initQty,
        memo: "신규 자재 직접 등록 (초기 입고)",
        user_name: userName,
        created_by: uid,
        date: kstDate,
        month: kstMonth,
        created_at: FieldValue.serverTimestamp(),
        reason_code: "RECEIPT",
        branch_uid: docBranchUid({ actor: userData }),
      };
    }

    applyStockChangeInTx(batch, stockBuffer, {
      mode: 'create',
      itemRef: docRef,
      item: { safety_stock: validated.safetyStock, item_name: rawItemData.item_name },
      prevQty: 0,
      nextQty: initQty,
      fallbackName: rawItemData.item_name,
      itemExtra: {
        ...itemPayload,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      },
      itRef: txRef,
      itDoc,
      noAlarm: true,
    });

    await batch.commit();

    return NextResponse.json({ success: true, message: "Item created successfully", id: docRef.id }, { status: 200 });
  } catch (error: any) {
    console.error('[Inventory Items POST Error]:', error);
    const status = error?.status;
    if (typeof status === 'number' && status < 500) {
      return NextResponse.json({ success: false, error: error.message, code: error?.code, field: error?.field }, { status });
    }
    return NextResponse.json({ success: false, error: '서버 오류가 발생했습니다.', code: error?.code, field: error?.field }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const uid = auth.uid;
    const userData = auth.userData;

    const body = await req.json();
    const { company_code, listId, itemId, updateData, isMultiMove } = body;

    if (!company_code || !listId || (!itemId && !isMultiMove)) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    if (userData.company_code !== company_code) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    const canWrite = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
    if (!canWrite) {
      return NextResponse.json({ success: false, error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
    }

    if (isMultiMove) {
      const { itemIds, folderId } = body;
      const batch = adminDb.batch();
      itemIds.forEach((id: string) => {
        const ref = adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items").doc(id);
        batch.update(ref, { folder_id: folderId, updated_at: FieldValue.serverTimestamp() });
      });
      await batch.commit();
      return NextResponse.json({ success: true, message: "Items moved successfully" }, { status: 200 });
    }

    const userName = userData.user_name || userData.name || userData.email || "담당자";
    await updateInventoryItem({
      adminDb,
      company_code,
      listId,
      itemId,
      updateData: updateData || {},
      uid,
      userName,
      actor: userData,
    });

    return NextResponse.json({ success: true, message: "Item updated successfully" }, { status: 200 });
  } catch (error: any) {
    console.error('[Inventory Items PUT Error]:', error);
    const status = error?.status;
    if (typeof status === 'number' && status < 500) {
      return NextResponse.json(
        { success: false, error: error.message, code: error?.code, field: error?.field },
        { status }
      );
    }
    return NextResponse.json(
      { success: false, error: '서버 오류가 발생했습니다.', code: error?.code, field: error?.field },
      { status: 500 }
    );
  }
}

export { DELETE } from "./route.parts";
