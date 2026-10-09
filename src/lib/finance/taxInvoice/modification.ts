import { ModifyCode, TaxInvoiceItem, PartySnapshot } from './schema';
import { vatOf } from '@/lib/sales/orderAmounts';

export interface OriginalInvoiceInput {
  id: string;
  write_date: string;
  supply_amount: number;
  tax_amount: number;
  nts_confirm_no?: string;
  items?: TaxInvoiceItem[];
  buyer_snapshot?: PartySnapshot;
}

export interface ModificationInput {
  change_supply?: number;
  change_date?: string;
  return_supply?: number;
  return_date?: string;
  cancel_date?: string;
  letter_of_credit_date?: string;
  zero_tax_rate?: boolean;
  corrected_buyer?: PartySnapshot;
  corrected_items?: TaxInvoiceItem[];
  corrected_supply?: number;
  corrected_tax?: number;
  write_date?: string;
}

export interface PlannedModificationDocument {
  modify_code: ModifyCode;
  modify_idx: number;
  write_date: string;
  supply_amount: number;
  tax_amount: number;
  tax_type: 'TAX' | 'ZERO_TAX';
  org_invoice_id: string;
  org_nts_confirm_no?: string;
  items?: TaxInvoiceItem[];
  buyer_snapshot?: PartySnapshot;
}

export type PlanModificationResult =
  | { ok: true; documents: PlannedModificationDocument[] }
  | { ok: false; code: string; message: string };

function negativeItems(items?: TaxInvoiceItem[]): TaxInvoiceItem[] | undefined {
  if (!items) return undefined;
  return items.map((item) => ({
    ...item,
    qty: -Math.abs(item.qty),
    supply: -Math.abs(item.supply),
    tax: -Math.abs(item.tax),
  }));
}

function makeOriginalNegativeDoc(
  original: OriginalInvoiceInput,
  modifyCode: ModifyCode,
  writeDate: string,
  modifyIdx = 0
): PlannedModificationDocument {
  return {
    modify_code: modifyCode,
    modify_idx: modifyIdx,
    write_date: writeDate,
    supply_amount: -original.supply_amount,
    tax_amount: -original.tax_amount,
    tax_type: 'TAX',
    org_invoice_id: original.id,
    org_nts_confirm_no: original.nts_confirm_no,
    items: negativeItems(original.items),
    buyer_snapshot: original.buyer_snapshot,
  };
}

/** 수정세금계산서 6대 사유별 발행 계획 수립 순수 함수 (§5 T6) */
export function planModification(
  original: OriginalInvoiceInput,
  reason: number,
  input: ModificationInput = {}
): PlanModificationResult {
  const orgDate = original.write_date;
  const orgSupply = original.supply_amount;

  switch (reason) {
    case 1: {
      const correctedSupply = input.corrected_supply ?? orgSupply;
      const correctedTax = input.corrected_tax ?? vatOf(correctedSupply);
      return {
        ok: true,
        documents: [
          makeOriginalNegativeDoc(original, 1, orgDate, 0),
          {
            modify_code: 1,
            modify_idx: 1,
            write_date: orgDate,
            supply_amount: correctedSupply,
            tax_amount: correctedTax,
            tax_type: 'TAX',
            org_invoice_id: original.id,
            org_nts_confirm_no: original.nts_confirm_no,
            items: input.corrected_items ?? original.items,
            buyer_snapshot: input.corrected_buyer ?? original.buyer_snapshot,
          },
        ],
      };
    }
    case 2: {
      const changeSupply = input.change_supply;
      if (typeof changeSupply !== 'number' || changeSupply === 0) {
        return { ok: false, code: 'INVALID_CHANGE_AMOUNT', message: '변동 공급가액이 올바르지 않습니다.' };
      }
      if (changeSupply < 0 && Math.abs(changeSupply) > orgSupply) {
        return { ok: false, code: 'MODIFY_EXCEEDS_ORIGINAL', message: '공급가액 감소액이 원본 공급가액을 초과할 수 없습니다.' };
      }
      const changeDate = input.change_date || input.write_date;
      if (!changeDate) return { ok: false, code: 'DATE_REQUIRED', message: '변동일자가 필요합니다.' };
      const changeTax = changeSupply >= 0 ? vatOf(changeSupply) : -vatOf(Math.abs(changeSupply));
      return {
        ok: true,
        documents: [{
          modify_code: 2,
          modify_idx: 0,
          write_date: changeDate,
          supply_amount: changeSupply,
          tax_amount: changeTax,
          tax_type: 'TAX',
          org_invoice_id: original.id,
          org_nts_confirm_no: original.nts_confirm_no,
          buyer_snapshot: original.buyer_snapshot,
        }],
      };
    }
    case 3: {
      const rawReturn = input.return_supply;
      if (typeof rawReturn !== 'number' || rawReturn === 0) {
        return { ok: false, code: 'INVALID_RETURN_AMOUNT', message: '환입 공급가액이 올바르지 않습니다.' };
      }
      const returnSupply = -Math.abs(rawReturn);
      if (Math.abs(returnSupply) > orgSupply) {
        return { ok: false, code: 'MODIFY_EXCEEDS_ORIGINAL', message: '환입 금액이 원본 공급가액을 초과할 수 없습니다.' };
      }
      const returnDate = input.return_date || input.write_date;
      if (!returnDate) return { ok: false, code: 'DATE_REQUIRED', message: '환입일자가 필요합니다.' };
      return {
        ok: true,
        documents: [{
          modify_code: 3,
          modify_idx: 0,
          write_date: returnDate,
          supply_amount: returnSupply,
          tax_amount: -vatOf(Math.abs(returnSupply)),
          tax_type: 'TAX',
          org_invoice_id: original.id,
          org_nts_confirm_no: original.nts_confirm_no,
          buyer_snapshot: original.buyer_snapshot,
        }],
      };
    }
    case 4: {
      const cancelDate = input.cancel_date || input.write_date;
      if (!cancelDate) return { ok: false, code: 'DATE_REQUIRED', message: '해제일자가 필요합니다.' };
      return { ok: true, documents: [makeOriginalNegativeDoc(original, 4, cancelDate, 0)] };
    }
    case 5: {
      if (!input.zero_tax_rate || !input.letter_of_credit_date) {
        return { ok: false, code: 'ZERO_TAX_RATE_REQUIRED', message: '내국신용장 개설일 및 영세율 정보가 필수입니다.' };
      }
      return {
        ok: true,
        documents: [
          makeOriginalNegativeDoc(original, 5, orgDate, 0),
          {
            modify_code: 5,
            modify_idx: 1,
            write_date: orgDate,
            supply_amount: orgSupply,
            tax_amount: 0,
            tax_type: 'ZERO_TAX',
            org_invoice_id: original.id,
            org_nts_confirm_no: original.nts_confirm_no,
            items: original.items,
            buyer_snapshot: original.buyer_snapshot,
          },
        ],
      };
    }
    case 6: {
      return { ok: true, documents: [makeOriginalNegativeDoc(original, 6, orgDate, 0)] };
    }
    default:
      return { ok: false, code: 'INVALID_MODIFY_CODE', message: `올바르지 않은 수정사유 코드입니다: ${reason}` };
  }
}
