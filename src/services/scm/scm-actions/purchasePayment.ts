import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { checkModuleEntitlement } from "@/lib/moduleEntitlement";
import { getPostingMode, resolveEntryStatus } from "@/lib/finance/postingMode";
import { buildPurchasePaymentJournal } from "./purchaseJournal";
import { assertMonthOpen, AccountingMonthLockedError } from "@/lib/finance/monthLock";
import { toKstDateString } from "@/lib/kst";
import { buildPaymentPayable, buildPaymentReversalPayable } from "@/lib/finance/supplierLedger";
import { buildReversalEntry } from "@/lib/finance/reversal";
import type { PurchaseOrder } from "@/hooks/purchaseOrders/types";
import type { ScmActionContext } from "./types";

export async function handlePurchasePayment(context: ScmActionContext) {
  const { payload, companyRef, adminDb, uid, company_code, role } = context;
  try {
    const orderId = payload?.order_id || payload?.orderId;
    if (!orderId || typeof orderId !== "string" || !orderId.trim()) {
      return NextResponse.json({ error: "발주서 ID(order_id)는 필수입니다." }, { status: 400 });
    }
    const paid = Boolean(payload?.paid);
    const isFinanceSubscribed = (await checkModuleEntitlement(company_code, "finance", role)).allowed;
    const postingMode = isFinanceSubscribed ? await getPostingMode(adminDb, company_code) : null;
    const poRef = companyRef.collection("PurchaseOrders").doc(orderId);
    let alreadyPaid = false, resultStatus: "PAID" | "UNPAID" | "PARTIALLY_PAID" = "PAID";

    await adminDb.runTransaction(async (transaction: any) => {
      const poSnap = await transaction.get(poRef);
      if (!poSnap.exists) throw Object.assign(new Error("발주서를 찾을 수 없습니다."), { status: 404 });
      const poData = poSnap.data() as PurchaseOrder;

      const payColl = companyRef.collection("supplierPayables");
      const pSnap = await transaction.get(payColl.where("po_id", "==", orderId));
      const payableDocs = pSnap && Array.isArray(pSnap.docs)
        ? pSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })) : [];

      if (paid) {
        const totalAmt = Number(poData.total_amount || 0);
        const cum = poData.cumulative_paid_amount !== undefined
          ? Number(poData.cumulative_paid_amount || 0) : (poData.payment_status === "PAID" ? totalAmt : 0);
        const purDocs = payableDocs.filter((d: any) => d.type === "PURCHASE" || d.ref_type === "INBOUND" || d.id.startsWith("PUR_"));
        const cap = purDocs.length === 0 ? Math.max(0, totalAmt - cum)
          : Math.max(0, Math.min(payableDocs.reduce((s: number, d: any) => s + (Number(d.amount) || 0), 0), totalAmt - cum));

        if (poData.payment_status === "PAID" && cap <= 0) { alreadyPaid = true; return; }

        let paymentAmount: number;
        const rawAmt = payload?.payment_amount ?? payload?.paymentAmount;
        if (rawAmt === undefined) {
          if (cap <= 0) throw Object.assign(new Error("미지급 잔액이 없습니다."), { status: 409, code: "NO_PAYABLE_AMOUNT" });
          paymentAmount = cap;
        } else {
          if (typeof rawAmt !== "number" || !Number.isSafeInteger(rawAmt) || rawAmt <= 0) {
            throw Object.assign(new Error("지급액은 1 이상의 정수여야 합니다."), { status: 400, code: "INVALID_INPUT" });
          }
          if (rawAmt > cap) {
            throw Object.assign(new Error(`지급액(${rawAmt})이 지급 상한(${cap})을 초과합니다.`), { status: 409, code: "PAYMENT_EXCEEDS_PAYABLE" });
          }
          paymentAmount = rawAmt;
        }

        if (isFinanceSubscribed && paymentAmount > 0) {
          const lockDb = typeof adminDb?.collection === "function" ? adminDb : { collection: () => ({ doc: () => companyRef }) };
          await assertMonthOpen(lockDb, company_code, toKstDateString(), transaction);
        }

        const maxPaySeq = payableDocs.filter((d: any) => d.type === "PAYMENT").reduce((max: number, d: any) =>
          Math.max(max, Number(d.payment_seq ?? d.id.split("_").pop()) || 0), 0);
        const nextSeq = Math.max(Number(poData.payment_seq || 0), maxPaySeq) + 1, newCum = cum + paymentAmount;
        const isPoDone = poData.status === "RECEIVED" || poData.status === "COMPLETED";
        const isFullyPaid = (totalAmt > 0 && newCum >= totalAmt) || (isPoDone && cap - paymentAmount === 0);
        resultStatus = isFullyPaid ? "PAID" : "PARTIALLY_PAID";

        let journalId: string | undefined;
        if (isFinanceSubscribed && paymentAmount > 0) {
          const journalRef = companyRef.collection("JournalEntries").doc();
          const jData = buildPurchasePaymentJournal({
            uid, poId: orderId, total: paymentAmount, status: resolveEntryStatus(postingMode, "AUTO"),
            supplierId: poData.supplier_id || poData.vendor_id || undefined,
          });
          transaction.set(journalRef, jData);
          journalId = journalRef.id;
        }

        let payableId: string | undefined, ledgerSkippedReason: string | undefined;
        const supplierId = (poData.supplier_id || poData.vendor_id || "").trim();
        if (supplierId) {
          const pRes = buildPaymentPayable({
            poId: orderId, paymentSeq: nextSeq, paymentAmount, supplierId,
            supplierName: poData.supplier_name, branchId: poData.branch_id, journalId, uid,
          });
          if ("data" in pRes) {
            transaction.set(companyRef.collection("supplierPayables").doc(pRes.id), pRes.data);
            payableId = pRes.id;
          }
        } else { ledgerSkippedReason = "SUPPLIER_MISSING"; }

        const poUpdates: Record<string, unknown> = {
          payment_seq: nextSeq, cumulative_paid_amount: newCum, payment_status: resultStatus,
          updated_at: FieldValue.serverTimestamp(),
          ...(payableId ? { payment_ledger_id: payableId } : {}),
          ...(journalId ? { payment_journal_id: journalId } : {}),
          ...(ledgerSkippedReason ? { ledger_skipped_reason: ledgerSkippedReason } : {}),
          ...(isFullyPaid ? { paid_at: new Date().toISOString(), paid_by: uid } : {}),
        };
        transaction.update(poRef, poUpdates);
      } else {
        const payDocs = payableDocs.filter((d: any) => d.type === "PAYMENT" && (d.ref_type === "PO_PAYMENT" || d.id.startsWith("PAY_")));
        const payRevDocs = payableDocs.filter((d: any) => d.type === "PAYMENT" && (d.ref_type === "PO_PAYMENT_REVERSAL" || d.id.startsWith("PAYREV_")));
        const revSeqs = new Set(payRevDocs.map((d: any) => d.payment_seq ?? (d.ref_id ? Number(d.ref_id.split("_").pop()) : null)).filter(Boolean));
        const revPayIds = new Set(payRevDocs.map((d: any) => d.ref_id || `PAY_${orderId}_${d.payment_seq}`).filter(Boolean));
        const unrevPayDocs = payDocs.filter((d: any) => {
          const seq = d.payment_seq ?? Number(d.id.split("_").pop());
          return !revSeqs.has(seq) && !revPayIds.has(d.id);
        });

        if (unrevPayDocs.length === 0) {
          throw Object.assign(new Error("원장 이전 지급은 전표 역분개로 처리"), { status: 409, code: "NO_CANCELABLE_PAYMENT" });
        }

        unrevPayDocs.sort((a: any, b: any) => {
          const sA = a.payment_seq ?? Number(a.id.split("_").pop()) ?? 0;
          const sB = b.payment_seq ?? Number(b.id.split("_").pop()) ?? 0;
          return sB - sA;
        });
        const targetPay = unrevPayDocs[0], targetSeq = targetPay.payment_seq ?? Number(targetPay.id.split("_").pop()) ?? 1;

        if (Number(targetPay.allocated_amount || 0) > 0) {
          throw Object.assign(new Error("이미 반제된 지급 건은 취소할 수 없습니다. 먼저 반제를 해제하세요."), { status: 409, code: "PAYMENT_ALLOCATED" });
        }

        const cancelledAmount = Math.abs(Number(targetPay.amount || 0)), origJId = targetPay.journal_id;
        let revJId: string | undefined;

        if (origJId) {
          const origJRef = companyRef.collection("JournalEntries").doc(origJId);
          const origJSnap = await transaction.get(origJRef);
          if (origJSnap.exists) {
            const origJData = origJSnap.data() || {};
            if (origJData.reversed_by) throw Object.assign(new Error("이미 역분개된 지급 전표입니다."), { status: 409, code: "ALREADY_REVERSED" });
            if (origJData.status === "POSTED" || origJData.status === "APPROVED") {
              const lockDb = typeof adminDb?.collection === "function" ? adminDb : { collection: () => ({ doc: () => companyRef }) };
              await assertMonthOpen(lockDb, company_code, toKstDateString(), transaction);
              const revEntry = {
                ...buildReversalEntry({ ...origJData, id: origJRef.id }, { uid, date: toKstDateString(), reason: `발주 ${orderId} 지급 취소 역분개` }),
                company_code, created_at: new Date().toISOString(),
              };
              const revJRef = companyRef.collection("JournalEntries").doc();
              transaction.set(revJRef, revEntry);
              transaction.update(origJRef, { reversed_by: revJRef.id, reversed_at: new Date().toISOString() });
              revJId = revJRef.id;
            } else if (origJData.status === "DRAFT" || origJData.status === "PENDING") {
              transaction.update(origJRef, { status: "CANCELLED", cancelled_at: new Date().toISOString(), cancelled_by: uid });
            }
          }
        }

        const supplierId = targetPay.supplier_id || poData.supplier_id || poData.vendor_id;
        if (supplierId && cancelledAmount > 0) {
          const revPayable = buildPaymentReversalPayable({
            poId: orderId, paymentSeq: targetSeq, reversalAmount: cancelledAmount, originalLedgerId: targetPay.id,
            supplierId, supplierName: targetPay.supplier_name || poData.supplier_name, branchId: targetPay.branch_id || poData.branch_id,
            journalId: revJId, accountCode: targetPay.account_code || "251", uid,
          });
          if ("data" in revPayable) {
            transaction.create(companyRef.collection("supplierPayables").doc(revPayable.id), revPayable.data);
          }
        }

        const remDocs = unrevPayDocs.slice(1);
        const newSeq = remDocs.reduce((max: number, d: any) => Math.max(max, Number(d.payment_seq ?? d.id.split("_").pop()) || 0), 0);
        const remLastPay = remDocs[0], newCum = Math.max(0, Number(poData.cumulative_paid_amount || 0) - cancelledAmount);
        resultStatus = newCum > 0 ? "PARTIALLY_PAID" : "UNPAID";
        const poUpdates: Record<string, unknown> = {
          payment_status: resultStatus, cumulative_paid_amount: newCum, payment_seq: newSeq,
          payment_ledger_id: remLastPay?.id || null, payment_journal_id: remLastPay?.journal_id || null,
          updated_at: FieldValue.serverTimestamp(),
          ...(resultStatus === "UNPAID" ? { paid_at: null, paid_by: null } : {}),
        };
        transaction.update(poRef, poUpdates);
      }
    });

    if (alreadyPaid) return NextResponse.json({ success: true, order_id: orderId, alreadyPaid: true, payment_status: "PAID" });
    return NextResponse.json({ success: true, order_id: orderId, payment_status: resultStatus });
  } catch (error: any) {
    if (error instanceof AccountingMonthLockedError || error?.code === "ACCOUNTING_MONTH_LOCKED") {
      return NextResponse.json({ error: `${error.month || ""}은 회계 마감된 달입니다`, code: "ACCOUNTING_MONTH_LOCKED" }, { status: 409 });
    }
    if (error?.code === 6 || error?.code === "already-exists" || error?.code === "ALREADY_EXISTS") {
      return NextResponse.json({ error: "이미 역분개된 지급 내역입니다.", code: "ALREADY_EXISTS" }, { status: 409 });
    }
    const s = error?.status ?? error?.statusCode;
    if (typeof s === "number" && s >= 400 && s <= 599) {
      return NextResponse.json({ error: error.message || "지급 처리 실패", code: error?.code }, { status: s });
    }
    return NextResponse.json({ error: "서버 내부 오류가 발생했습니다." }, { status: 500 });
  }
}
