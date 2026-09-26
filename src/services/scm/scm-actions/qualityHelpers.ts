import { toKstDateString } from "@/lib/kst";
import { JournalEntrySchema, assertBalanced } from "@/validators/journalEntry.schema";

export function getPoPrice(poItemsSnap: any, poData: any, itemId: string, fallback?: any) {
  let found: any = null;
  if (poItemsSnap?.empty === false) {
    found = poItemsSnap.docs.map((d: any) => ({ ...d.data(), id: d.id })).find((d: any) => (d.item_id || d.id || d.sku_code) === itemId);
  }
  if (!found && Array.isArray(poData?.items)) {
    found = poData.items.find((it: any) => (it.item_id || it.sku_code) === itemId);
  }
  const raw = found ? (found.unit_price ?? found.price ?? found.cost_price ?? found.unitPrice) : fallback;
  return { itemName: found?.item_name || "", unitPrice: typeof raw === "number" && !isNaN(raw) && raw > 0 ? raw : null };
}

export function recordReturnJournal(
  ref: any,
  tx: any,
  uid: string,
  docId: string,
  desc: string,
  amount: number,
  status: 'DRAFT' | 'POSTED' = 'DRAFT',
  inboundId?: string | null,
  orderId?: string | null
) {
  const data: Record<string, any> = {
    type: "MANUAL" as const,
    date: toKstDateString(),
    total_amount: amount,
    description: desc,
    source: "PURCHASE_RETURN",
    source_doc_id: docId,
    status,
    ...(inboundId ? { inbound_id: inboundId } : {}),
    ...(orderId ? { order_id: orderId } : {}),
    lines: [
      { account_code: "251", account_name: "외상매입금", debit: amount, credit: 0, memo: "반품 외상매입금 차감" },
      { account_code: "146", account_name: "상품", debit: 0, credit: amount, memo: "반품 상품 대변 차감" },
    ],
    created_at: new Date().toISOString(),
    created_by: uid,
  };
  JournalEntrySchema.parse(data);
  assertBalanced(data as any);
  tx.set(ref, data);
}

export async function checkReturnJournalCap(
  tx: any,
  companyRef: any,
  { inbId, poId, amount }: { inbId?: string | null; poId?: string | null; amount?: number }
): Promise<{ allowed: boolean; reason?: 'NO_PURCHASE_JOURNAL' | 'EXCEEDS_BOOKED_PURCHASE' }> {
  if (inbId) {
    const pjSnap = await tx.get(
      companyRef.collection("JournalEntries").where("source", "==", "PURCHASE").where("inbound_id", "==", inbId).limit(1)
    );
    if (!pjSnap || pjSnap.empty) {
      return { allowed: false, reason: "NO_PURCHASE_JOURNAL" };
    }
    const pjTotal = pjSnap.docs.reduce((acc: number, d: any) => acc + Number(d.data()?.total_amount || 0), 0);
    if (pjTotal <= 0) {
      return { allowed: false, reason: "NO_PURCHASE_JOURNAL" };
    }
    const existingReturnSnap = await tx.get(
      companyRef.collection("JournalEntries").where("source", "==", "PURCHASE_RETURN").where("inbound_id", "==", inbId)
    );
    const existingSum = (!existingReturnSnap || existingReturnSnap.empty)
      ? 0
      : existingReturnSnap.docs.reduce((acc: number, d: any) => acc + Number(d.data()?.total_amount || 0), 0);

    if (typeof amount === 'number' && existingSum + amount > pjTotal) {
      return { allowed: false, reason: "EXCEEDS_BOOKED_PURCHASE" };
    }

    if (poId) {
      const poPjSnap = await tx.get(
        companyRef.collection("JournalEntries").where("source", "==", "PURCHASE").where("source_doc_id", "==", poId)
      );
      if (poPjSnap && !poPjSnap.empty) {
        const poPjTotal = poPjSnap.docs.reduce((acc: number, d: any) => acc + Number(d.data()?.total_amount || 0), 0);
        const poReturnSnap = await tx.get(
          companyRef.collection("JournalEntries").where("source", "==", "PURCHASE_RETURN").where("order_id", "==", poId)
        );
        const poReturnSum = (!poReturnSnap || poReturnSnap.empty)
          ? 0
          : poReturnSnap.docs.reduce((acc: number, d: any) => acc + Number(d.data()?.total_amount || 0), 0);

        if (typeof amount === 'number' && poPjTotal > 0 && poReturnSum + amount > poPjTotal) {
          return { allowed: false, reason: "EXCEEDS_BOOKED_PURCHASE" };
        }
      }
    }

    return { allowed: true };
  } else if (poId) {
    const pjSnap = await tx.get(
      companyRef.collection("JournalEntries").where("source", "==", "PURCHASE").where("source_doc_id", "==", poId)
    );
    if (!pjSnap || pjSnap.empty) {
      return { allowed: false, reason: "NO_PURCHASE_JOURNAL" };
    }
    const pjTotal = pjSnap.docs.reduce((acc: number, d: any) => acc + Number(d.data()?.total_amount || 0), 0);
    if (pjTotal <= 0) {
      return { allowed: false, reason: "NO_PURCHASE_JOURNAL" };
    }
    const existingReturnSnap = await tx.get(
      companyRef.collection("JournalEntries").where("source", "==", "PURCHASE_RETURN").where("order_id", "==", poId)
    );
    const existingSum = (!existingReturnSnap || existingReturnSnap.empty)
      ? 0
      : existingReturnSnap.docs.reduce((acc: number, d: any) => acc + Number(d.data()?.total_amount || 0), 0);

    if (typeof amount === 'number' && existingSum + amount > pjTotal) {
      return { allowed: false, reason: "EXCEEDS_BOOKED_PURCHASE" };
    }

    return { allowed: true };
  } else {
    return { allowed: false, reason: "NO_PURCHASE_JOURNAL" };
  }
}

export const stripUndefined = (obj: Record<string, any>) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
