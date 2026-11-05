import type { PlannedModificationDocument } from '../modification';
import type { TaxInvoiceItem } from '../schema';
import { singleItem } from './snapshots';
import { invoiceRefs, type FlowActor, type FlowDeps } from './types';

/** 원본 전체를 음수로 상쇄하는 사유 — 같은 원본에 두 번 하면 이중 상쇄가 된다 */
export const FULL_NEGATION = [1, 4, 5, 6];

export function itemsFor(pd: PlannedModificationDocument, fallbackName: string): TaxInvoiceItem[] {
  const items = pd.items;
  if (items && items.length > 0 && items.reduce((s, it) => s + it.supply, 0) === pd.supply_amount) return items;
  return [singleItem(fallbackName, pd.supply_amount)];
}

export function modifyDoc(org: Record<string, unknown>, pd: PlannedModificationDocument, groupId: string, actor: FlowActor, ts: unknown) {
  const orgItems = Array.isArray(org.items) ? (org.items as TaxInvoiceItem[]) : [];
  const firstName = orgItems[0]?.name || (orgItems[0] as any)?.item_name || '수정세금계산서';
  return {
    branch_id: org.branch_id ?? null,
    type: '매출',
    issue_type: 'MODIFY',
    modify_code: pd.modify_code,
    org_nts_confirm_no: pd.org_nts_confirm_no,
    modify_group_id: groupId,
    date: pd.write_date,
    write_date: pd.write_date,
    supply_amount: pd.supply_amount,
    tax_amount: pd.tax_amount,
    tax_type: org.tax_type === 'ZERO_TAX' ? 'ZERO_TAX' : 'TAX',
    items: itemsFor(pd, firstName),
    buyer_snapshot: org.buyer_snapshot,
    created_at: ts,
    created_by: actor.uid,
  };
}

/** 앞 문서가 실패하면 뒤 문서는 호출하지 않고 FAILED 로 둔다(나중에 발행 버튼으로 다시 시도 가능) */
export async function markSkipped(deps: FlowDeps, cc: string, invoiceId: string, mgtKey: string) {
  const { invRef } = invoiceRefs(deps.db, cc, invoiceId);
  await deps.db.runTransaction(async (tx: any) => {
    const snap = await tx.get(invRef);
    const cur = snap.exists ? (snap.data() as Record<string, unknown>) : null;
    if (cur && cur.mgt_key === mgtKey && cur.issue_state === 'PENDING') {
      tx.update(invRef, { issue_state: 'FAILED', nts_sync_due: false, issue_error: { code: 'SKIPPED_PREVIOUS_FAILED', message: '앞 문서 발행 실패로 보류' } });
    }
  });
}
