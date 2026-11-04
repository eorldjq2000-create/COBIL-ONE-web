import { describe, it, expect } from 'vitest';
import { mapCodefBankRow, formatCodefBankDate } from './codefBankMapper';
import { normalizeBankRow } from '@/lib/bank/bankRowNormalize';

describe('codefBankMapper & bankRowNormalize integration test', () => {
  it('formats CODEF date and time to standard date string', () => {
    expect(formatCodefBankDate('20261104', '091200')).toBe('2026-11-04 09:12:00');
    expect(formatCodefBankDate('20261104', '000000')).toBe('2026-11-04');
    expect(formatCodefBankDate('20261104')).toBe('2026-11-04');
  });

  it('transforms CODEF raw row into bankRowNormalize input format', () => {
    const rawCodef = {
      resAccountTrDate: '20261104',
      resAccountTrTime: '143000',
      resAccountInAmt: '1,250,000',
      resAccountOutAmt: '0',
      resAccountBalAmt: '10,000,000',
      resAccountDesc1: '거래처 수금',
      resAccountDesc2: '(주)코빌',
    };

    const inputRow = mapCodefBankRow(rawCodef);
    expect(inputRow['거래일시']).toBe('2026-11-04 14:30:00');
    expect(inputRow['입금액']).toBe(1250000);
    expect(inputRow['출금액']).toBe(0);
    expect(inputRow['적요']).toBe('거래처 수금 (주)코빌');
    expect(inputRow['잔액']).toBe(10000000);
  });

  it('CRITICAL: 엑셀 업로드와 자동 수집의 동일 거래가 100% 동일한 fingerprint/hash/id 생성 (SPEC §6 중복 1건)', () => {
    const accountNo = '123-456-789012';

    // 1) 엑셀 업로드 행
    const excelRow = {
      '거래일자': '2026-11-04',
      '적요': '운영자금 입금',
      '입금액': 500000,
      '출금액': 0,
    };
    const excelFpMap = new Map<string, number>();
    const excelResult = normalizeBankRow(accountNo, excelRow, 0, excelFpMap);

    // 2) CODEF 자동 수집 행
    const codefRaw = {
      resAccountTrDate: '20261104',
      resAccountTrTime: '000000',
      resAccountInAmt: '500,000',
      resAccountOutAmt: '0',
      resAccountDesc1: '운영자금 입금',
    };
    const mappedRow = mapCodefBankRow(codefRaw);
    const codefFpMap = new Map<string, number>();
    const codefResult = normalizeBankRow(accountNo, mappedRow, 0, codefFpMap);

    expect(excelResult.valid).toBe(true);
    expect(codefResult.valid).toBe(true);

    // 두 경로의 id 및 hash가 완전히 동일해야 함!
    expect(codefResult.row?.id).toBe(excelResult.row?.id);
    expect(codefResult.row?.hash).toBe(excelResult.row?.hash);
    expect(codefResult.row?.amount).toBe(500000);
    expect(codefResult.row?.type).toBe('DEPOSIT');
    expect(codefResult.row?.seq).toBe(1);
  });

  it('동일 날짜 동일 금액 동일 적요 2건 발생 시 seq 순번(_1, _2)으로 구분', () => {
    const accountNo = '123-456-789012';
    const sharedFpMap = new Map<string, number>();

    const row1 = mapCodefBankRow({
      resAccountTrDate: '20261104',
      resAccountInAmt: '10000',
      resAccountOutAmt: '0',
      resAccountDesc1: '식대 지급',
    });
    const res1 = normalizeBankRow(accountNo, row1, 0, sharedFpMap);

    const row2 = mapCodefBankRow({
      resAccountTrDate: '20261104',
      resAccountInAmt: '10000',
      resAccountOutAmt: '0',
      resAccountDesc1: '식대 지급',
    });
    const res2 = normalizeBankRow(accountNo, row2, 1, sharedFpMap);

    expect(res1.row?.id).toBe('123-456-789012_2026-11-04_10000_식대 지급_1');
    expect(res2.row?.id).toBe('123-456-789012_2026-11-04_10000_식대 지급_2');
    expect(res1.row?.seq).toBe(1);
    expect(res2.row?.seq).toBe(2);
  });

  it('출금 행(WITHDRAWAL) 정규화 검증', () => {
    const accountNo = '123-456-789012';
    const fpMap = new Map<string, number>();

    const row = mapCodefBankRow({
      resAccountTrDate: '20261104',
      resAccountInAmt: '0',
      resAccountOutAmt: '75000',
      resAccountDesc1: '통신비 자동이체',
    });
    const res = normalizeBankRow(accountNo, row, 0, fpMap);

    expect(res.valid).toBe(true);
    expect(res.row?.type).toBe('WITHDRAWAL');
    expect(res.row?.amount).toBe(75000);
  });
});
