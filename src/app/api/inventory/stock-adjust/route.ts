import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { FieldValue } from "firebase-admin/firestore";
import { checkWritePermission } from "@/utils/permissions";

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();

    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const userData = userDoc.data()!;
    const company_code = userData.company_code || userData.company_code;
    const userName = userData.user_name || userData.name || "담당자";

    if (!company_code) {
      return NextResponse.json({ error: "회사 코드가 없습니다." }, { status: 400 });
    }

    // 재고 조정은 canManageWarehouse 필수 — 매트릭스 기반 서버 검증
    const canWrite = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
    }
    const body = await request.json();
    const { materialCode, qty, type } = body;

    if (!materialCode || !qty || (type !== "IN" && type !== "OUT")) {
      return NextResponse.json({ error: "올바르지 않은 파라미터입니다." }, { status: 400 });
    }

    const adjustQty = Number(qty);
    if (isNaN(adjustQty) || adjustQty <= 0) {
      return NextResponse.json({ error: "수량은 0보다 커야 합니다." }, { status: 400 });
    }

    await adminDb.runTransaction(async (transaction) => {
      const itemRef = adminDb.collection("Companies").doc(company_code).collection("Inventory").doc(materialCode);
      const itemSnap = await transaction.get(itemRef);

      const currentQty = itemSnap.exists ? (itemSnap.data()?.quantity || 0) : 0;
      if (type === "OUT" && currentQty < adjustQty) {
        throw new Error(`[음수 재고 방지 차단] 현재 재고(${currentQty}개)보다 출고 요청 수량(${adjustQty}개)이 큽니다.`);
      }

      const newQty = type === "IN" ? currentQty + adjustQty : currentQty - adjustQty;
      transaction.set(itemRef, {
        material_code: materialCode,
        quantity: newQty,
        updated_at: FieldValue.serverTimestamp()
      }, { merge: true });

      const logRef = adminDb.collection("Companies").doc(company_code).collection("StockLogs").doc();
      transaction.set(logRef, {
        material_code: materialCode,
        changeQty: type === "IN" ? adjustQty : -adjustQty,
        finalQty: newQty,
        updatedBy: userName,
        created_at: FieldValue.serverTimestamp()
      });
    });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error("Stock Adjust API Error:", error);
    if (error.message && error.message.includes("[음수 재고 방지 차단]")) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: "재고 처리 중 서버 오류가 발생했습니다." }, { status: 500 });
  }
}
