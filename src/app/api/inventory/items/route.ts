import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from 'firebase-admin/firestore';
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { checkWritePermission } from "@/utils/permissions";

async function verifyAuth(req: NextRequest) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new Error("Unauthorized");
  }
  const token = authHeader.split("Bearer ")[1];
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("Project ID missing");
  return await verifyFirebaseIdToken(token, projectId);
}

export async function POST(req: NextRequest) {
  try {
    const decodedToken = await verifyAuth(req);
    const body = await req.json();
    const { company_code, listId, folderId, ...itemData } = body;

    if (!company_code || !listId || !folderId || !itemData.item_name) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    const userDoc = await adminDb.collection("Users").doc(decodedToken.uid).get();
    if (userDoc.data()?.company_code !== company_code) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    // 품목 등록/수정은 canManageWarehouse 필수 — 매트릭스 기반 서버 검증
    const canWrite = await checkWritePermission(decodedToken.uid, company_code, 'canManageWarehouse', adminDb);
    if (!canWrite) {
      return NextResponse.json({ success: false, error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
    }

    const batch = adminDb.batch();
    const docRef = adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items").doc();
    const userData = userDoc.data();
    const userName = userData?.user_name || userData?.name || decodedToken.email || "시스템 사용자";

    batch.set(docRef, {
      ...itemData,
      folder_id: folderId,
      company_code: company_code,
      is_deleted: false,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp()
    });

    const initQty = Number(itemData.quantity || 0);
    if (initQty > 0) {
      const txRef = adminDb.collection("Companies").doc(company_code).collection("Inventory_Transactions").doc();
      const now = new Date();
      const kstDate = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const kstMonth = kstDate.slice(0, 7);

      batch.set(txRef, {
        company_code: company_code,
        branch_id: userData?.branch || "공통",
        list_id: listId,
        folder_id: folderId,
        item_id: docRef.id,
        item_name: itemData.item_name,
        sku_code: itemData.sku_code || "",
        type: "IN",
        quantity: initQty,
        memo: "신규 자재 직접 등록 (초기 입고)",
        user_name: userName,
        created_by: decodedToken.uid,
        date: kstDate,
        month: kstMonth,
        created_at: FieldValue.serverTimestamp()
      });
    }

    await batch.commit();

    return NextResponse.json({ success: true, message: "Item created successfully", id: docRef.id }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.message === "Unauthorized" ? 401 : 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const decodedToken = await verifyAuth(req);
    const body = await req.json();
    const { company_code, listId, itemId, updateData, isMultiMove } = body;

    if (!company_code || !listId || (!itemId && !isMultiMove)) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    const userDoc = await adminDb.collection("Users").doc(decodedToken.uid).get();
    if (userDoc.data()?.company_code !== company_code) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    const canWrite = await checkWritePermission(decodedToken.uid, company_code, 'canManageWarehouse', adminDb);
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

    const docRef = adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items").doc(itemId);
    await docRef.update({
      ...updateData,
      updated_at: FieldValue.serverTimestamp()
    });

    return NextResponse.json({ success: true, message: "Item updated successfully" }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.message === "Unauthorized" ? 401 : 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const decodedToken = await verifyAuth(req);
    const body = await req.json();
    const { company_code, listId, itemId } = body;

    if (!company_code || !listId || !itemId) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    const userDoc = await adminDb.collection("Users").doc(decodedToken.uid).get();
    if (userDoc.data()?.company_code !== company_code) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    const canWrite = await checkWritePermission(decodedToken.uid, company_code, 'canManageWarehouse', adminDb);
    if (!canWrite) {
      return NextResponse.json({ success: false, error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
    }

    const docRef = adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items").doc(itemId);
    await docRef.update({
      is_deleted: true,
      deletedAt: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
      deletedBy: decodedToken.uid
    });

    return NextResponse.json({ success: true, message: "Item deleted successfully" }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.message === "Unauthorized" ? 401 : 500 });
  }
}
