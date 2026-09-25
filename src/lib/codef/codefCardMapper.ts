import crypto from 'crypto';
import { classifyMerchant } from '@/lib/cardClassifier';

export type CancelStatus = 'NORMAL' | 'CANCELLED' | 'PARTIAL' | 'REJECTED';

export interface CodefMappedTransaction {
  id: string;
  card_no: string;
  approved_at: string;
  merchant_name: string;
  amount: number;
  supply_value: number;
  tax_value: number;
  vat_estimated: boolean;
  categoryRecommendation: string;
  deductibleStatus: 'DEDUCTIBLE' | 'NON_DEDUCTIBLE';
  entryType: 'CODEF';
  isScrapped: boolean;
  cancel_status: CancelStatus;
  cancel_amount: number;
  approval_no: string;
  merchant_biz_no: string;
  organization: string;
  purchase_yn: string;
  legacy_hash: string;
  uid: string;
}

export function generateCodefDocId(
  organization: string,
  resCardNo: string,
  resApprovalNo: string,
  resUsedDate: string,
  resUsedTime: string
): string {
  const seed = `${organization}|${resCardNo}|${resApprovalNo}|${resUsedDate}|${resUsedTime}`;
  const hash = crypto.createHash('sha256').update(seed).digest('hex').substring(0, 32);
  return `CODEF_${hash}`;
}

export function generateLegacyHash(
  approved_at: string,
  amount: number,
  merchant_name: string
): string {
  const safeMerchant = merchant_name.replace(/\//g, '_');
  const cleanApprovedAt = approved_at.replace(/\s+/g, '');
  return `CARD_${cleanApprovedAt}_${amount}_${safeMerchant}`;
}

export function formatCodefDateTime(resUsedDate: string, resUsedTime: string): string {
  const cd = (resUsedDate || '').replace(/[^0-9]/g, '');
  const ct = (resUsedTime || '').replace(/[^0-9]/g, '').padEnd(6, '0').slice(0, 6);
  const dateStr = cd.length === 8 ? `${cd.slice(0, 4)}-${cd.slice(4, 6)}-${cd.slice(6, 8)}` : cd;
  const timeStr = ct.length === 6 ? `${ct.slice(0, 2)}:${ct.slice(2, 4)}:${ct.slice(4, 6)}` : '00:00:00';
  return `${dateStr} ${timeStr}`;
}

export function mapCancelStatus(resCancelYN: any): CancelStatus {
  const val = String(resCancelYN ?? '').trim();
  if (val === '1') return 'CANCELLED';
  if (val === '2') return 'PARTIAL';
  if (val === '3') return 'REJECTED';
  return 'NORMAL';
}

/**
 * Maps a single CODEF card approval list row to internal CardTransaction schema.
 * Returns null if row is invalid or amount cannot be parsed.
 */
export function mapCodefApprovalRow(
  row: Record<string, any>,
  organization: string,
  uid: string
): CodefMappedTransaction | null {
  if (!row || typeof row !== 'object') return null;

  const resCardNo = String(row.resCardNo || '').trim();
  const resApprovalNo = String(row.resApprovalNo || '').trim();
  const resUsedDate = String(row.resUsedDate || '').trim();
  const resUsedTime = String(row.resUsedTime || '').trim();
  const resMemberStoreName = String(row.resMemberStoreName || '').trim();

  // Item 8: 승인번호·사용일시 비어 있는 행은 건너뛰기
  if (!resApprovalNo || !resUsedDate) return null;

  // Determine amount (foreign vs domestic)
  const isForeign =
    row.resHomeForeignType === '2' ||
    row.resHomeForeignType === 2 ||
    (row.resCurrency && String(row.resCurrency).toUpperCase() !== 'KRW');

  const rawAmountStr = isForeign ? row.resKRWAmt : row.resUsedAmount;
  if (rawAmountStr === undefined || rawAmountStr === null || String(rawAmountStr).trim() === '') {
    return null;
  }

  const amount = Number(String(rawAmountStr).replace(/,/g, ''));
  if (isNaN(amount)) {
    return null;
  }

  // Supply value and tax value calculation
  let supply_value: number;
  let tax_value: number;
  let vat_estimated = false;

  if (
    row.resVAT !== undefined &&
    row.resVAT !== null &&
    String(row.resVAT).trim() !== '' &&
    !isNaN(Number(String(row.resVAT).replace(/,/g, '')))
  ) {
    tax_value = Number(String(row.resVAT).replace(/,/g, ''));
    supply_value = amount - tax_value;
  } else {
    supply_value = Math.round(amount / 1.1);
    tax_value = amount - supply_value;
    vat_estimated = true;
  }

  const approved_at = formatCodefDateTime(resUsedDate, resUsedTime);
  const merchant_name = resMemberStoreName || '법인카드 가맹점';
  const categoryRecommendation = classifyMerchant(merchant_name).name;
  const legacy_hash = generateLegacyHash(approved_at, amount, merchant_name);
  const id = generateCodefDocId(organization, resCardNo, resApprovalNo, resUsedDate, resUsedTime);
  const cancel_status = mapCancelStatus(row.resCancelYN);
  const rawCancelStr = row.resCancelAmount !== undefined && row.resCancelAmount !== null
    ? String(row.resCancelAmount).replace(/,/g, '').trim()
    : '';
  const parsedCancel = rawCancelStr !== '' ? Number(rawCancelStr) : 0;
  const cancel_amount = !isNaN(parsedCancel) ? parsedCancel : 0;

  return {
    id,
    card_no: resCardNo,
    approved_at,
    merchant_name,
    amount,
    supply_value,
    tax_value,
    vat_estimated,
    categoryRecommendation,
    deductibleStatus: 'DEDUCTIBLE',
    entryType: 'CODEF',
    isScrapped: true,
    cancel_status,
    cancel_amount,
    approval_no: resApprovalNo,
    merchant_biz_no: String(row.resMemberStoreCorpNo || row.resMemberStoreBizNo || '').trim(),
    organization,
    purchase_yn: String(row.resPurchaseYN || '').trim(),
    legacy_hash,
    uid,
  };
}

/**
 * Returns update payload containing only CODEF-owned mutable fields.
 * Preserves user-facing manual fields like claimStatus or custom notes.
 */
export function getCodefUpdatePayload(
  mapped: CodefMappedTransaction,
  syncedTimestamp: any
): Record<string, any> {
  return {
    cancel_status: mapped.cancel_status,
    cancel_amount: mapped.cancel_amount,
    purchase_yn: mapped.purchase_yn,
    synced_at: syncedTimestamp,
  };
}

export function mapCodefApprovalRows(
  rows: any[],
  organization: string,
  uid: string
): { transactions: CodefMappedTransaction[]; skippedCount: number } {
  const transactions: CodefMappedTransaction[] = [];
  let skippedCount = 0;
  if (!Array.isArray(rows)) return { transactions, skippedCount: 0 };
  for (const row of rows) {
    const mapped = mapCodefApprovalRow(row, organization, uid);
    if (mapped) transactions.push(mapped); else skippedCount += 1;
  }
  return { transactions, skippedCount };
}
