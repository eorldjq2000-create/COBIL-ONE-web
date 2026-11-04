import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { ImportShipment, ImportFxSettlement } from '@/lib/trade/imports/types';
import { assertValidImportTransition } from '@/lib/trade/imports/statusTransition';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { fxSettlement } from '@/lib/trade/imports/fxSettlement';
import { toKstDateString } from '@/lib/kst';

export interface SettleImportInput {
  settlement_rate: number;
  settled_date?: string;
  currency?: string;
  bank_account_code?: string;
  branch_uid?: string | null;
}

export interface SettleImportResult {
  shipment: ImportShipment;
  journal_entry_id: string;
  fx_settlement: ImportFxSettlement;
}

export async function settleImportPayment(
  company_code: string,
  id: string,
  uid: string,
  input: SettleImportInput
): Promise<SettleImportResult> {
  const db = getFirestore();
  const companyRef = db.collection('Companies').doc(company_code);
  const shipmentRef = companyRef.collection('ImportShipments').doc(id);
  const settledDate = input.settled_date || toKstDateString();

  return await db.runTransaction(async (transaction) => {
    const shipmentSnap = await transaction.get(shipmentRef);
    if (!shipmentSnap.exists) {
      throw new Error('수입 건을 찾을 수 없습니다.');
    }

    const shipment = shipmentSnap.data() as ImportShipment;
    assertValidImportTransition(shipment.status, 'CLOSED');

    await assertMonthOpen(db, company_code, settledDate, transaction);

    const totalForeign = shipment.lines.reduce(
      (acc, l) => acc + (l.amount_foreign || l.qty * l.unit_price_foreign),
      0
    );

    const fx = fxSettlement(
      shipment.fx_rate_at_po,
      input.settlement_rate,
      totalForeign,
      input.currency || shipment.currency || 'USD',
      settledDate
    );

    const bankAccount = input.bank_account_code || '103';
    const journalRef = companyRef.collection('JournalEntries').doc();
    const absDiff = Math.abs(fx.fx_diff_krw);
    const bookingKrw = fx.booking_amount_krw;
    const settleKrw = fx.settlement_amount_krw;

    const lines: Array<{
      account_code: string;
      account_name: string;
      debit: number;
      credit: number;
      memo?: string;
    }> = [];

    let totalAmount = 0;

    if (fx.fx_type === 'FX_LOSS') {
      totalAmount = settleKrw;
      lines.push(
        { account_code: '251', account_name: '외상매입금', debit: bookingKrw, credit: 0, memo: `[수입결제] ${shipment.shipment_no} 외상매입금` },
        { account_code: '952', account_name: '외환차손', debit: absDiff, credit: 0, memo: `[외환차손] 환율차액` },
        { account_code: bankAccount, account_name: '보통예금', debit: 0, credit: settleKrw, memo: `[수입결제] ${shipment.shipment_no} 지급` }
      );
    } else if (fx.fx_type === 'FX_GAIN') {
      totalAmount = bookingKrw;
      lines.push(
        { account_code: '251', account_name: '외상매입금', debit: bookingKrw, credit: 0, memo: `[수입결제] ${shipment.shipment_no} 외상매입금` },
        { account_code: bankAccount, account_name: '보통예금', debit: 0, credit: settleKrw, memo: `[수입결제] ${shipment.shipment_no} 지급` },
        { account_code: '907', account_name: '외환차익', debit: 0, credit: absDiff, memo: `[외환차익] 환율차액` }
      );
    } else {
      totalAmount = bookingKrw;
      lines.push(
        { account_code: '251', account_name: '외상매입금', debit: bookingKrw, credit: 0, memo: `[수입결제] ${shipment.shipment_no} 외상매입금` },
        { account_code: bankAccount, account_name: '보통예금', debit: 0, credit: settleKrw, memo: `[수입결제] ${shipment.shipment_no} 지급` }
      );
    }

    const journalData = {
      type: 'MANUAL',
      date: settledDate,
      total_amount: totalAmount,
      description: `[수입결제] ${shipment.shipment_no} (${shipment.supplier_name})`,
      source: 'IMPORT_SETTLEMENT',
      source_doc_id: shipment.id,
      status: 'POSTED',
      currency: shipment.currency,
      foreign_amount: totalForeign,
      booking_rate: shipment.fx_rate_at_po,
      settlement_rate: input.settlement_rate,
      lines,
      created_at: FieldValue.serverTimestamp(),
      created_by: uid,
      branch_uid: shipment.branch_uid || input.branch_uid || null,
    };

    transaction.set(journalRef, journalData);

    const fxRecord: ImportFxSettlement = {
      settlement_rate: input.settlement_rate,
      settled_date: settledDate,
      booking_amount_krw: bookingKrw,
      settlement_amount_krw: settleKrw,
      fx_diff_krw: fx.fx_diff_krw,
      fx_type: fx.fx_type,
      fx_account_code: fx.fx_account_code,
      fx_account_name: fx.fx_account_name,
      journal_entry_id: journalRef.id,
    };

    const updates: Record<string, any> = {
      status: 'CLOSED',
      settled_at: settledDate,
      fx_settlement: fxRecord,
      updated_at: FieldValue.serverTimestamp(),
    };

    transaction.update(shipmentRef, updates);

    return {
      shipment: { ...shipment, ...updates },
      journal_entry_id: journalRef.id,
      fx_settlement: fxRecord,
    };
  });
}
