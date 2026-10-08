import { describe, it, expect } from 'vitest';
import { parseRows } from './salesOrderImport.parse';

describe('salesOrderImport.parse — parseRows', () => {
  it('정상 2주문 묶기 (주문당 복수 품목 및 순서 유지)', () => {
    const raw = [
      { 주문키: 'ORD-1', 거래처명: '거래처A', 납기일: '2026-10-20', 품목명: '품목1', 규격: 'Spec1', 수량: 10, 단가: 5000, 메모: '메모1' },
      { 주문키: 'ORD-1', 거래처명: '거래처A', 납기일: '2026-10-20', 품목명: '품목2', 수량: 5, 단가: 2000 },
      { 주문키: 'ORD-2', 거래처명: '거래처B', 납기일: '2026-10-22', 품목명: '품목3', 수량: 2, 단가: 10000, 메모: '메모2' },
    ];
    const { orders, errors } = parseRows(raw);
    expect(errors).toHaveLength(0);
    expect(orders).toHaveLength(2);
    expect(orders[0].key).toBe('ORD-1');
    expect(orders[0].clientName).toBe('거래처A');
    expect(orders[0].deliveryDate).toBe('2026-10-20');
    expect(orders[0].memo).toBe('메모1');
    expect(orders[0].items).toHaveLength(2);
    expect(orders[0].items[0].total_price).toBe(50000);
    expect(orders[0].items[1].total_price).toBe(10000);

    expect(orders[1].key).toBe('ORD-2');
    expect(orders[1].clientName).toBe('거래처B');
    expect(orders[1].items).toHaveLength(1);
    expect(orders[1].items[0].total_price).toBe(20000);
  });

  it('필수 열 빈 값 오류 (REQUIRED_FIELD_MISSING)', () => {
    const raw = [
      { 주문키: '', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P', 수량: 1 },
      { 주문키: 'K1', 거래처명: '', 납기일: '2026-10-20', 품목명: 'P', 수량: 1 },
      { 주문키: 'K2', 거래처명: 'A', 납기일: '', 품목명: 'P', 수량: 1 },
      { 주문키: 'K3', 거래처명: 'A', 납기일: '2026-10-20', 품목명: '', 수량: 1 },
      { 주문키: 'K4', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P', 수량: null },
    ];
    const { orders, errors } = parseRows(raw);
    expect(orders).toHaveLength(0);
    expect(errors.length).toBeGreaterThanOrEqual(5);
    expect(errors.every((e) => e.code === 'REQUIRED_FIELD_MISSING')).toBe(true);
  });

  it('날짜 2026-02-30 오류 검출 (INVALID_DELIVERY_DATE)', () => {
    const raw = [{ 주문키: 'O1', 거래처명: 'A', 납기일: '2026-02-30', 품목명: 'P', 수량: 1, 단가: 100 }];
    const { orders, errors } = parseRows(raw);
    expect(orders).toHaveLength(0);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('INVALID_DELIVERY_DATE');
  });

  it('수량 0 및 1.5 비정수 오류 검출 (INVALID_QUANTITY)', () => {
    const raw = [
      { 주문키: 'O1', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P1', 수량: 0, 단가: 100 },
      { 주문키: 'O2', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P2', 수량: 1.5, 단가: 100 },
    ];
    const { orders, errors } = parseRows(raw);
    expect(orders).toHaveLength(0);
    expect(errors).toHaveLength(2);
    expect(errors[0].code).toBe('INVALID_QUANTITY');
    expect(errors[1].code).toBe('INVALID_QUANTITY');
  });

  it('단가 -1 음수 오류 검출 (INVALID_PRICE)', () => {
    const raw = [{ 주문키: 'O1', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P', 수량: 1, 단가: -1 }];
    const { orders, errors } = parseRows(raw);
    expect(orders).toHaveLength(0);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('INVALID_PRICE');
  });

  it('같은 주문키 다른 거래처명 → 주문 전체 오류 (ORDER_METADATA_MISMATCH)', () => {
    const raw = [
      { 주문키: 'ORD-1', 거래처명: '거래처A', 납기일: '2026-10-20', 품목명: 'P1', 수량: 1, 단가: 100 },
      { 주문키: 'ORD-1', 거래처명: '거래처B', 납기일: '2026-10-20', 품목명: 'P2', 수량: 1, 단가: 100 },
    ];
    const { orders, errors } = parseRows(raw);
    expect(orders).toHaveLength(0);
    expect(errors.some((e) => e.code === 'ORDER_METADATA_MISMATCH')).toBe(true);
  });

  it('한 주문당 201품목 초과 시 주문 오류 (ORDER_ITEMS_LIMIT_EXCEEDED)', () => {
    const raw = Array.from({ length: 201 }, (_, i) => ({
      주문키: 'ORD-1', 거래처명: 'A', 납기일: '2026-10-20', 품목명: `P${i}`, 수량: 1, 단가: 100,
    }));
    const { orders, errors } = parseRows(raw);
    expect(orders).toHaveLength(0);
    expect(errors.some((e) => e.code === 'ORDER_ITEMS_LIMIT_EXCEEDED')).toBe(true);
  });

  it('금액 overflow 오류 검출 (AMOUNT_OVERFLOW)', () => {
    const raw = [{ 주문키: 'O1', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P', 수량: 1000000000, 단가: 10000000000 }];
    const { orders, errors } = parseRows(raw);
    expect(orders).toHaveLength(0);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('AMOUNT_OVERFLOW');
  });

  it('엑셀 행 번호 정확도 (헤더=1, 첫 데이터=2 또는 __row 보존)', () => {
    const res1 = parseRows([
      { 주문키: '', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P', 수량: 1 },
      { 주문키: '', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P', 수량: 1 },
    ]);
    expect(res1.errors[0].row).toBe(2);
    expect(res1.errors[1].row).toBe(3);

    const res2 = parseRows([{ __row: 10, 주문키: '', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P', 수량: 1 }]);
    expect(res2.errors[0].row).toBe(10);
  });
});
