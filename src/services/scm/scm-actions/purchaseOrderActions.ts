import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getPostingMode, resolveEntryStatus } from "@/lib/finance/postingMode";
import { checkModuleEntitlement } from "@/lib/moduleEntitlement";
import { buildPurchasePaymentJournal } from "./purchaseJournal";
import { assertMonthOpen, AccountingMonthLockedError } from "@/lib/finance/monthLock";
import { toKstDateString } from "@/lib/kst";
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
        closed_at: new Date().toISOString(),
        closed_by: uid,
        updated_at: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({ success: true, order_id: orderId, status: "COMPLETED" });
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
  const { payload, companyRef, adminDb, uid, company_code, role } = context;
  try {
    const orderId = payload?.order_id || payload?.orderId;
    if (!orderId || typeof orderId !== "string" || !orderId.trim()) {
      return NextResponse.json({ error: "발주서 ID(order_id)는 필수입니다." }, { status: 400 });
    }

    const paid = Boolean(payload?.paid);

    const isFinanceSubscribed = paid
      ? (await checkModuleEntitlement(company_code, "finance", role)).allowed
      : false;

    const postingMode = isFinanceSubscribed
      ? await getPostingMode(adminDb, company_code)
      : null;

    const poRef = companyRef.collection("PurchaseOrders").doc(orderId);
    let alreadyPaid = false;
    let journalId: string | undefined;

    await adminDb.runTransaction(async (transaction: any) => {
      const poSnap = await transaction.get(poRef);
      if (!poSnap.exists) {
        throw Object.assign(new Error("발주서를 찾을 수 없습니다."), { status: 404 });
      }

      const poData = poSnap.data()!;

      // 이미 PAID 면 전표 다시 만들지 않음(409 아님, 200 alreadyPaid)
      if (paid && poData.payment_status === "PAID") {
        alreadyPaid = true;
        return;
      }

      if (paid) {
        if (isFinanceSubscribed && Number(poData.total_amount || 0) > 0) {
          const lockDb = typeof adminDb?.collection === "function" ? adminDb : {
            collection: () => ({ doc: () => companyRef }),
          };
          await assertMonthOpen(lockDb, company_code, toKstDateString(), transaction);
        }

        transaction.update(poRef, {
          payment_status: "PAID",
          paid_at: new Date().toISOString(),
          paid_by: uid,
          updated_at: FieldValue.serverTimestamp(),
        });

        if (isFinanceSubscribed) {
          const total = Number(poData.total_amount || 0);
          if (total > 0) {
            const journalRef = companyRef.collection("JournalEntries").doc();
            const entryStatus = resolveEntryStatus(postingMode, "AUTO");
            const journalData = buildPurchasePaymentJournal({
              uid,
              poId: orderId,
              total,
              status: entryStatus,
              supplierId: poData.supplier_id || poData.vendor_id || undefined,
            });
            transaction.set(journalRef, journalData);
            journalId = journalRef.id;
          }
        }
      } else {
        transaction.update(poRef, {
          payment_status: "UNPAID",
          paid_at: null,
          paid_by: null,
          updated_at: FieldValue.serverTimestamp(),
        });
      }
    });

    if (alreadyPaid) {
      return NextResponse.json({
        success: true,
        order_id: orderId,
        alreadyPaid: true,
        payment_status: "PAID",
      });
    }

    return NextResponse.json({
      success: true,
      order_id: orderId,
      payment_status: paid ? "PAID" : "UNPAID",
      ...(journalId ? { journal_id: journalId } : {}),
    });
  } catch (error: any) {
    if (error instanceof AccountingMonthLockedError || error?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json(
        { error: `${error.month || ''}은 회계 마감된 달입니다`, code: 'ACCOUNTING_MONTH_LOCKED' },
        { status: 409 }
      );
    }
    const rawStatus = error?.status ?? error?.statusCode;
    const isValidStatus =
      typeof rawStatus === "number" &&
      Number.isInteger(rawStatus) &&
      rawStatus >= 400 &&
      rawStatus <= 599;
    if (isValidStatus) {
      return NextResponse.json(
        { error: error.message || "지급 상태 변경 실패" },
        { status: rawStatus }
      );
    }
    return NextResponse.json({ error: "서버 내부 오류가 발생했습니다." }, { status: 500 });
  }
}
