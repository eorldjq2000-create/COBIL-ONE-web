import { describe, it, expect } from 'vitest';
import {
  mapCodefApprovalRow,
  mapCodefApprovalRows,
  generateCodefDocId,
  generateLegacyHash,
  mapCancelStatus,
} from './codefCardMapper';

describe('codefCardMapper unit tests', () => {
  // 8. Domestic approval row mapped to all fields
  it('8. should map domestic approval row with all required fields', () => {
    const rawRow = {
      resCardNo: '9411-****-****-1234',
      resApprovalNo: '12345678',
      resUsedDate: '20260901',
      resUsedTime: '140307',
      resMemberStoreName: '스타벅스 강남점',
      resUsedAmount: '6500',
      resVAT: '591',
      resHomeForeignType: '1',
      resCancelYN: '0',
      resCancelAmount: '0',
      resMemberStoreCorpNo: '123-45-67890',
      resPurchaseYN: '1',
    };

    const mapped = mapCodefApprovalRow(rawRow, '0301', 'user_123');
    expect(mapped).not.toBeNull();
    if (!mapped) return;

    expect(mapped.card_no).toBe('9411-****-****-1234');
    expect(mapped.approved_at).toBe('2026-09-01 14:03:07');
    expect(mapped.merchant_name).toBe('스타벅스 강남점');
    expect(mapped.amount).toBe(6500);
    expect(mapped.supply_value).toBe(6500 - 591);
    expect(mapped.tax_value).toBe(591);
    expect(mapped.vat_estimated).toBe(false);
    expect(mapped.entryType).toBe('CODEF');
    expect(mapped.isScrapped).toBe(true);
    expect(mapped.deductibleStatus).toBe('DEDUCTIBLE');
    expect(mapped.cancel_status).toBe('NORMAL');
    expect(mapped.categoryRecommendation).toBe('복리후생비');
    expect(mapped.organization).toBe('0301');
    expect(mapped.uid).toBe('user_123');
    expect(mapped.id.startsWith('CODEF_')).toBe(true);
  });

  // 9. Foreign, VAT estimation, cancel statuses, and unparseable amount skip
  it('9. should handle foreign currency, VAT estimation, cancel statuses, and skip invalid amounts', () => {
    // Foreign transaction uses resKRWAmt
    const foreignRow = {
      resCardNo: '9411-****-****-1234',
      resApprovalNo: '99887766',
      resUsedDate: '20260915',
      resUsedTime: '100000',
      resMemberStoreName: 'GITHUB.COM',
      resUsedAmount: '20.00',
      resKRWAmt: '27500',
      resCurrency: 'USD',
      resHomeForeignType: '2',
      resCancelYN: '0',
    };
    const mappedForeign = mapCodefApprovalRow(foreignRow, '0301', 'user_123');
    expect(mappedForeign?.amount).toBe(27500);

    // VAT absent -> vat_estimated = true
    const noVatRow = {
      resCardNo: '9411-****-****-1234',
      resApprovalNo: '11223344',
      resUsedDate: '20260915',
      resUsedTime: '110000',
      resMemberStoreName: '일반식당',
      resUsedAmount: '11000',
      resHomeForeignType: '1',
      resCancelYN: '0',
    };
    const mappedNoVat = mapCodefApprovalRow(noVatRow, '0301', 'user_123');
    expect(mappedNoVat?.vat_estimated).toBe(true);
    expect(mappedNoVat?.supply_value).toBe(10000);
    expect(mappedNoVat?.tax_value).toBe(1000);

    // Cancel statuses
    expect(mapCancelStatus('0')).toBe('NORMAL');
    expect(mapCancelStatus('1')).toBe('CANCELLED');
    expect(mapCancelStatus('2')).toBe('PARTIAL');
    expect(mapCancelStatus('3')).toBe('REJECTED');

    // M4: cancel_amount parses comma and whitespace strings into numbers accurately ("1,000" -> 1000)
    const cancelCommaRow = {
      resCardNo: '9411-****-****-1234',
      resApprovalNo: '77665544',
      resUsedDate: '20260915',
      resUsedTime: '120000',
      resMemberStoreName: '부분취소매장',
      resUsedAmount: '10,000',
      resCancelYN: '2',
      resCancelAmount: ' 1,000 ',
    };
    const mappedCancelComma = mapCodefApprovalRow(cancelCommaRow, '0301', 'user_123');
    expect(mappedCancelComma?.cancel_status).toBe('PARTIAL');
    expect(mappedCancelComma?.cancel_amount).toBe(1000);

    // Invalid amount parsing -> null
    const invalidAmountRow = {
      resCardNo: '9411-****-****-1234',
      resApprovalNo: '11223344',
      resUsedDate: '20260915',
      resUsedTime: '110000',
      resMemberStoreName: '비정상거래',
      resUsedAmount: 'NOT_A_NUMBER',
    };
    expect(mapCodefApprovalRow(invalidAmountRow, '0301', 'user_123')).toBeNull();

    // Item 8: Empty approval number or used date -> null
    const emptyApprovalRow = { ...invalidAmountRow, resUsedAmount: '5000', resApprovalNo: '' };
    expect(mapCodefApprovalRow(emptyApprovalRow, '0301', 'user_123')).toBeNull();

    const emptyDateRow = { ...invalidAmountRow, resUsedAmount: '5000', resUsedDate: '' };
    expect(mapCodefApprovalRow(emptyDateRow, '0301', 'user_123')).toBeNull();

    // mapCodefApprovalRows counts skipped rows accurately
    const multiRows = [
      { resCardNo: '1111', resApprovalNo: 'A1', resUsedDate: '20260901', resUsedTime: '120000', resUsedAmount: '1000' },
      emptyApprovalRow,
      emptyDateRow,
      invalidAmountRow,
    ];
    const { transactions, skippedCount } = mapCodefApprovalRows(multiRows, '0301', 'user_123');
    expect(transactions.length).toBe(1);
    expect(skippedCount).toBe(3);
  });

  // 10. Document ID determinism and legacy hash slash handling
  it('10. should have deterministic IDs and replace slash with underscore in legacy_hash', () => {
    const id1 = generateCodefDocId('0301', '9411-****-1234', 'APP001', '20260901', '120000');
    const id2 = generateCodefDocId('0301', '9411-****-1234', 'APP001', '20260901', '120000');
    expect(id1).toBe(id2);

    const idDiffCard = generateCodefDocId('0301', '9411-****-9999', 'APP001', '20260901', '120000');
    expect(id1).not.toBe(idDiffCard);

    // Slash in merchant name must be replaced with _ in legacy_hash
    const legacy = generateLegacyHash('2026-09-01 12:00:00', 10000, '커피/베이커리/강남');
    expect(legacy.includes('/')).toBe(false);
    expect(legacy).toBe('CARD_2026-09-0112:00:00_10000_커피_베이커리_강남');
  });
});
