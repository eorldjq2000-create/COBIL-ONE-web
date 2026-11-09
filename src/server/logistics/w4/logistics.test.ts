import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createShipmentSchema, dispatchSchema, driverCompleteSchema, freightCloseSchema, instructSchema,
  overviewSchema, quantitySchema } from './schema';

describe('W4 물류 입력 계약', () => {
  const base = { sales_order_id: crypto.randomUUID(), from_location_id: crypto.randomUUID() };
  it.each(['', ' ', 'HQ', 'ALL', 'company-code', '%2C', 'null', `${base.sales_order_id},${base.sales_order_id}`,
    ` ${base.sales_order_id}`, `${base.sales_order_id} `, null])('회사 코드·목록·빈 UUID를 거부한다: %s', value => {
    expect(createShipmentSchema.safeParse({ ...base, sales_order_id: value }).success).toBe(false);
  });
  it.each(['', ' ', '0', '-1', '1e2', '1.0000001', '100000000000000', '01', ' 1', null, 0, -1, 0.1,
    Infinity, Number.NaN, Number.MAX_SAFE_INTEGER])('잘못된 수량을 거부한다: %s', quantity => {
    expect(quantitySchema.safeParse(quantity).success).toBe(false);
  });
  it.each(['0.000001', '99999999999999.999999', '1', 1])('경계 수량을 정확한 문자열로 보존한다: %s', quantity => {
    expect(quantitySchema.parse(quantity)).toBe(String(quantity));
  });
  it('인식하지 못하는 입력을 버리지 않는다', () => {
    expect(createShipmentSchema.safeParse({ ...base, lines: [], status: 'SHIPPED' }).success).toBe(false);
    expect(createShipmentSchema.safeParse({ ...base, company_id: crypto.randomUUID() }).success).toBe(false);
    expect(createShipmentSchema.safeParse({ ...base, tracking_no: ' ' }).success).toBe(false);
  });
  it('대소문자가 다른 같은 행과 중복 예약을 거부한다', () => {
    const id = crypto.randomUUID();
    expect(createShipmentSchema.safeParse({ ...base, lines: [
      { sales_order_line_id: id, quantity: '1' }, { sales_order_line_id: id.toUpperCase(), quantity: '1' },
    ] }).success).toBe(false);
    const reservation_id = crypto.randomUUID();
    expect(createShipmentSchema.safeParse({ ...base, lines: [
      { sales_order_line_id: id, quantity: '1', reservation_id },
      { sales_order_line_id: crypto.randomUUID(), quantity: '1', reservation_id },
    ] }).success).toBe(false);
  });
  it('중복 배차와 존재하지 않는 날짜를 거부한다', () => {
    const id = crypto.randomUUID();
    expect(dispatchSchema.safeParse({ driver_id: id, vehicle_id: id, dispatch_date: '2026-11-09',
      shipment_ids: [id, id.toUpperCase()] }).success).toBe(false);
    expect(overviewSchema.safeParse({ starts_on: '2026-02-30', ends_on: '2026-03-01' }).success).toBe(false);
    expect(overviewSchema.safeParse({ starts_on: '2026-11-09', ends_on: '2026-11-08' }).success).toBe(false);
    expect(overviewSchema.safeParse({ starts_on: '2020-01-01', ends_on: '2026-11-09' }).success).toBe(false);
  });

  it.each([0, -1, 1.1, '0', '01', ' 1', '1 ', '', null, '9223372036854775808'])
    ('유효하지 않은 행 버전을 거부한다: %s', row_version => {
      expect(freightCloseSchema.safeParse({ row_version }).success).toBe(false);
    });
  it('bigint 행 버전은 반올림하지 않고 보존한다', () => {
    expect(freightCloseSchema.parse({ row_version: '9223372036854775807' }))
      .toEqual({ row_version: '9223372036854775807' });
  });
  it('출하지시 행과 기사 완료는 초과 입력·임의 동작을 허용하지 않는다', () => {
    expect(instructSchema.safeParse({ row_version: 1, lines: [] }).success).toBe(false);
    expect(driverCompleteSchema.safeParse({ action: 'CANCELLED', file_id: crypto.randomUUID() }).success).toBe(false);
    expect(driverCompleteSchema.safeParse({ action: 'DELIVERED', file_id: crypto.randomUUID(),
      company_id: crypto.randomUUID() }).success).toBe(false);
  });
});
