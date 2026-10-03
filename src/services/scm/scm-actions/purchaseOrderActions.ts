import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { handlePurchasePayment } from "./purchasePayment";
import type { ScmActionContext } from "./types";

export async function handleClosePo(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid } = context;
  try {
    const orderId = payload?.order_id || payload?.orderId;
    if (!orderId || typeof orderId !== "string" || !orderId.trim()) {
      return NextResponse.json({ error: "발주서 ID(order_id)는 필수입니다." }, { status: 400 });
    }

    const rawReason = typeof payload?.reason === "string" ? payload.reason.trim() : "";
    const closed_reason = rawReason.slice(0, 200);

    const poRef = companyRef.collection("PurchaseOrders").doc(orderId);

    await adminDb.runTransaction(async (transaction: any) => {
      const poSnap = await transaction.get(poRef);
      if (!poSnap.exists) {
        throw Object.assign(new Error("발주서를 찾을 수 없습니다."), { status: 404 });
      }

      const poData = poSnap.data()!;
      if (poData.status !== "APPROVED" && poData.status !== "PENDING_INBOUND") {
        throw Object.assign(
          new Error(`마감 가능한 발주 상태가 아닙니다. (현재 상태: ${poData.status})`),
          { status: 409 }
        );
      }

      transaction.update(poRef, {
        status: "COMPLETED",
        closed_reason,
        closed_by: uid,
        closed_at: new Date().toISOString(),
        updated_at: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({
      success: true,
      order_id: orderId,
      status: "COMPLETED",
    });
  } catch (error: any) {
    const rawStatus = error?.status ?? error?.statusCode;
    const isValidStatus =
      typeof rawStatus === "number" &&
      Number.isInteger(rawStatus) &&
      rawStatus >= 400 &&
      rawStatus <= 599;
    if (isValidStatus) {
      return NextResponse.json({ error: error.message || "발주 마감 실패" }, { status: rawStatus });
    }
    return NextResponse.json({ error: "서버 내부 오류가 발생했습니다." }, { status: 500 });
  }
}

export async function handleMarkPoPaid(context: ScmActionContext) {
  return handlePurchasePayment(context);
}
