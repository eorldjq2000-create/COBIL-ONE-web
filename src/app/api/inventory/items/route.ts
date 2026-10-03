import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { updateInventoryItem } from "@/services/inventory/itemUpdate";
import { validateItemCreate, buildCreatedItemPayload } from "@/services/inventory/itemCreate";

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const uid = auth.uid;
    const userData = auth.userData;

    const body = await req.json();
    const { company_code, listId, folderId, ...rawItemData } = body;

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

    const batch = adminDb.batch();
    const docRef = adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items").doc();
    const userName = userData.user_name || userData.name || userData.email || "시스템 사용자";

    batch.set(docRef, {
      ...itemPayload,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });

    const initQty = validated.quantity;
    if (initQty > 0) {
      const txRef = adminDb.collection("Companies").doc(company_code).collection("Inventory_Transactions").doc();
      const now = new Date();
      const kstDate = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const kstMonth = kstDate.slice(0, 7);

      batch.set(txRef, {
        company_code: company_code,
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
      });
    }

    await batch.commit();

    return NextResponse.json({ success: true, message: "Item created successfully", id: docRef.id }, { status: 200 });
  } catch (error: any) {
    console.error('[Inventory Items POST Error]:', error);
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
    });

    return NextResponse.json({ success: true, message: "Item updated successfully" }, { status: 200 });
  } catch (error: any) {
    console.error('[Inventory Items PUT Error]:', error);
    const status = error?.status;
    if (typeof status === 'number' && status < 500) {
      return NextResponse.json(
        { success: false, error: error.message, field: error?.field },
        { status }
      );
    }
    return NextResponse.json(
      { success: false, error: '서버 오류가 발생했습니다.', field: error?.field },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const uid = auth.uid;
    const userData = auth.userData;

    const body = await req.json();
    const { company_code, listId, itemId } = body;

    if (!company_code || !listId || !itemId) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    if (userData.company_code !== company_code) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    const canWrite = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
    if (!canWrite) {
      return NextResponse.json({ success: false, error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
    }

    const docRef = adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items").doc(itemId);
    await docRef.update({
      is_deleted: true,
      deletedAt: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
      deletedBy: uid
    });

    return NextResponse.json({ success: true, message: "Item deleted successfully" }, { status: 200 });
  } catch (error: any) {
    console.error('[Inventory Items DELETE Error]:', error);
    return NextResponse.json({ success: false, error: "서버 오류가 발생했습니다." }, { status: 500 });
  }
}
