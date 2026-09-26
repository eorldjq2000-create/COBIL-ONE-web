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
  inboundId?: string | null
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

export const stripUndefined = (obj: Record<string, any>) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
