import { resolveEntryStatus } from '@/lib/finance/postingMode';
import { buildSaleLedger, buildSalesJournal } from '@/services/sales/clientLedger';

export function recordShipmentAccounting(
  transaction: any, db: any, company_code: string, shipmentId: string, salesOrderId: string,
  salesData: any, resolvedClientName: string, calculatedSupplyAmount: number, calculatedVatAmount: number,
  finalBranchId: string, uid: string, financeOn: boolean, postingMode: any,
  branchUid?: string
) {
  const sl = buildSaleLedger({
    shipmentId, salesOrderId, clientId: salesData.client_id ?? null, clientName: resolvedClientName,
    supply: calculatedSupplyAmount, vat: calculatedVatAmount, branchId: finalBranchId, uid, occurredAt: new Date().toISOString(),
  });
  if (sl) {
    transaction.set(
      db.collection('Companies').doc(company_code).collection('clientReceivables').doc(sl.id),
      { ...sl.data, ...(branchUid ? { branch_uid: branchUid } : {}) }
    );
  }
  if (financeOn) {
    const sj = buildSalesJournal({
      shipmentId, supply: calculatedSupplyAmount, vat: calculatedVatAmount, status: resolveEntryStatus(postingMode, 'AUTO'), uid, clientId: salesData.client_id ?? null,
    });
    if (sj) {
      transaction.set(
        db.collection('Companies').doc(company_code).collection('JournalEntries').doc(),
        { ...sj, ...(branchUid ? { branch_uid: branchUid } : {}) }
      );
    }
  }
}
