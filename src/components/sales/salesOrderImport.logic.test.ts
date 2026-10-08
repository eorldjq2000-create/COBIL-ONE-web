import { describe, it, expect } from 'vitest';
import {
  getImportErrorMessage,
  canCommit,
  formatPrice,
  generateErrorCsv,
} from './salesOrderImport.logic';

describe('salesOrderImport.logic', () => {
  const dummyT = (key: string) => key;

  it('사유 코드 매핑 전부 정상 반환', () => {
    const codes = [
      'REQUIRED_FIELD_MISSING',
      'INVALID_DELIVERY_DATE',
      'INVALID_QUANTITY',
      'INVALID_PRICE',
      'ORDER_METADATA_MISMATCH',
      'ORDER_ITEMS_LIMIT_EXCEEDED',
      'ROW_LIMIT_EXCEEDED',
      'ORDERS_LIMIT_EXCEEDED',
      'AMOUNT_OVERFLOW',
      'CLIENT_NOT_FOUND',
      'CLIENT_AMBIGUOUS',
      'DUPLICATE',
      'CREDIT_LIMIT_EXCEEDED',
      'FAILED',
      'UNKNOWN_CODE',
    ];

    for (const code of codes) {
      const msg = getImportErrorMessage(code, dummyT);
      expect(typeof msg).toBe('string');
      expect(msg.length).toBeGreaterThan(0);
    }

    expect(getImportErrorMessage('REQUIRED_FIELD_MISSING', dummyT)).toBe('필수 입력 항목이 누락되었습니다.');
    expect(getImportErrorMessage('INVALID_DELIVERY_DATE', dummyT)).toBe('납기일 형식이 올바르지 않거나 존재하지 않는 날짜입니다.');
    expect(getImportErrorMessage('CLIENT_NOT_FOUND', dummyT)).toBe('거래처를 찾을 수 없거나 비활성화된 상태입니다.');
    expect(getImportErrorMessage('CLIENT_AMBIGUOUS', dummyT)).toBe('동일한 이름의 거래처가 2개 이상 존재합니다.');
    expect(getImportErrorMessage('UNKNOWN_CODE', dummyT)).toBe('수주 등록에 실패했습니다.');
  });

  it('등록 버튼 활성 조건 (canCommit) 검증', () => {
    // 1. 제출 중인 경우 비활성
    expect(canCommit({
      preview: { orders: [{ key: 'ORD-1', clientName: 'A', deliveryDate: '2026-10-20', itemCount: 1, total: 100 }] },
      isSubmitting: true,
      errors: [],
    })).toBe(false);

    // 2. 미리보기가 없는 경우 비활성
    expect(canCommit({
      preview: null,
      isSubmitting: false,
      errors: [],
    })).toBe(false);

    // 3. 오류가 1건이라도 있으면 비활성
    expect(canCommit({
      preview: { orders: [{ key: 'ORD-1', clientName: 'A', deliveryDate: '2026-10-20', itemCount: 1, total: 100 }] },
      isSubmitting: false,
      errors: [{ row: 2, code: 'REQUIRED_FIELD_MISSING' }],
    })).toBe(false);

    // 4. 정상 주문이 0건이면 비활성
    expect(canCommit({
      preview: { orders: [] },
      isSubmitting: false,
      errors: [],
    })).toBe(false);

    // 5. 오류 0건, 제출 중 아님, 정상 주문 1건 이상인 경우 활성
    expect(canCommit({
      preview: { orders: [{ key: 'ORD-1', clientName: 'A', deliveryDate: '2026-10-20', itemCount: 1, total: 100 }] },
      isSubmitting: false,
      errors: [],
    })).toBe(true);
  });

  it('formatPrice: 1000단위 콤마 포맷', () => {
    expect(formatPrice(1234567)).toBe('1,234,567');
    expect(formatPrice(0)).toBe('0');
  });

  it('generateErrorCsv: CSV 헤더 및 오류 행 직렬화 검증', () => {
    const errors = [
      { row: 2, key: 'ORD-1', code: 'REQUIRED_FIELD_MISSING' },
      { row: 5, code: 'INVALID_DELIVERY_DATE' },
    ];
    const csv = generateErrorCsv(errors, dummyT);
    expect(csv).toContain('행,주문키,사유');
    expect(csv).toContain('2,"ORD-1","필수 입력 항목이 누락되었습니다."');
    expect(csv).toContain('5,"","납기일 형식이 올바르지 않거나 존재하지 않는 날짜입니다."');
  });
});
