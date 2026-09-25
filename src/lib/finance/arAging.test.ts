import { describe, it, expect } from 'vitest';
import { computeArAging } from './arAging';

describe('computeArAging - 매출채권 연령분석 및 대손충당금 산출', () => {
  const TODAY = '2026-09-25';

  it('완납 주문 제외: 수금액이 주문액 이상이면 미수 목록 및 연령분석에서 제외', () => {
    const orders = [
      { id: 'ord_1', client_name: '고객A', total_amount: 1000000, due_date: '2026-09-10' },
    ];
    const collections = [
      { client: '고객A', amount: 1000000 },
    ];

    const result = computeArAging(orders, collections, TODAY);
    expect(result.orders).toHaveLength(0);
    expect(result.totalAr).toBe(0);
    expect(result.targetAllowance).toBe(0);
  });

  it('부분 수금 선입선출: 오래된 만기 주문부터 수금액이 소진됨', () => {
    const orders = [
      { id: 'ord_older', client_name: '고객B', total_amount: 1000000, due_date: '2026-08-01' },
      { id: 'ord_newer', client_name: '고객B', total_amount: 2000000, due_date: '2026-09-01' },
    ];
    // 150만원 수금 -> 오래된 100만원 전액 소진, 새로운 200만원 중 50만원 소진되어 150만원 잔액
    const collections = [
      { client: '고객B', amount: 1500000 },
    ];

    const result = computeArAging(orders, collections, TODAY);
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0].orderId).toBe('ord_newer');
    expect(result.orders[0].remainingBalance).toBe(1500000);
    expect(result.totalAr).toBe(1500000);
  });

  it('만기 없는 주문: due_date/delivery_date/주문일 모두 없으면 "만기 미상" 구간 (설정률 5%)', () => {
    const orders = [
      { id: 'ord_no_due', client_name: '고객C', total_amount: 1000000 },
    ];
    const collections: any[] = [];

    const result = computeArAging(orders, collections, TODAY);
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0].bucketKey).toBe('UNKNOWN');

    const unknownBucket = result.buckets.find((b) => b.key === 'UNKNOWN');
    expect(unknownBucket).toBeDefined();
    expect(unknownBucket?.amount).toBe(1000000);
    expect(unknownBucket?.allowanceRate).toBe(0.05);
    expect(result.targetAllowance).toBe(50000);
  });

  it('제외 상태 주문(CANCELLED, CANCELED, REJECTED)은 연령분석 집계에서 제외', () => {
    const orders = [
      { id: 'ord_cancelled', client_name: '고객D', total_amount: 1000000, due_date: '2026-09-01', status: 'CANCELLED' },
      { id: 'ord_rejected', client_name: '고객D', total_amount: 1000000, due_date: '2026-09-01', status: 'REJECTED' },
      { id: 'ord_valid', client_name: '고객D', total_amount: 500000, due_date: '2026-09-01', status: 'CONFIRMED' },
    ];
    const collections: any[] = [];

    const result = computeArAging(orders, collections, TODAY);
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0].orderId).toBe('ord_valid');
    expect(result.totalAr).toBe(500000);
  });

  it('구간 경계값 검증: 0일(기한내 1%), 1일(1~30일 5%), 30일(1~30일 5%), 31일(31~60일 20%), 90일(61~90일 50%), 91일(90일 초과 100%)', () => {
    const orders = [
      // 0일: 2026-09-25 -> 기한 내 (CURRENT)
      { id: 'ord_0d', client_name: '고객E', total_amount: 100000, due_date: '2026-09-25' },
      // 1일: 2026-09-24 -> 1~30일 (1_30)
      { id: 'ord_1d', client_name: '고객E', total_amount: 100000, due_date: '2026-09-24' },
      // 30일: 2026-08-26 -> 1~30일 (1_30)
      { id: 'ord_30d', client_name: '고객E', total_amount: 100000, due_date: '2026-08-26' },
      // 31일: 2026-08-25 -> 31~60일 (31_60)
      { id: 'ord_31d', client_name: '고객E', total_amount: 100000, due_date: '2026-08-25' },
      // 90일: 2026-06-27 -> 61~90일 (61_90)
      { id: 'ord_90d', client_name: '고객E', total_amount: 100000, due_date: '2026-06-27' },
      // 91일: 2026-06-26 -> 90일 초과 (OVER_90)
      { id: 'ord_91d', client_name: '고객E', total_amount: 100000, due_date: '2026-06-26' },
    ];

    const result = computeArAging(orders, [], TODAY);
    const bucketMap = Object.fromEntries(result.buckets.map((b) => [b.key, b]));

    expect(bucketMap.CURRENT.amount).toBe(100000);
    expect(bucketMap['1_30'].amount).toBe(200000); // 1일 + 30일
    expect(bucketMap['31_60'].amount).toBe(100000); // 31일
    expect(bucketMap['61_90'].amount).toBe(100000); // 90일
    expect(bucketMap.OVER_90.amount).toBe(100000); // 91일

    // 목표 충당금 계산:
    // CURRENT: 100,000 * 0.01 = 1,000
    // 1_30: 200,000 * 0.05 = 10,000
    // 31_60: 100,000 * 0.20 = 20,000
    // 61_90: 100,000 * 0.50 = 50,000
    // OVER_90: 100,000 * 1.00 = 100,000
    // Total = 1,000 + 10,000 + 20,000 + 50,000 + 100,000 = 181,000
    expect(result.targetAllowance).toBe(181000);
  });

  it('created_at = 2026-09-24T16:00:00Z(=KST 09-25) 인 주문의 만기일이 2026-09-25', () => {
    const orders = [
      { id: 'ord_kst_created', client_name: '고객K', total_amount: 100000, created_at: '2026-09-24T16:00:00Z' },
    ];
    const result = computeArAging(orders, [], TODAY);
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0].dueDate).toBe('2026-09-25');
  });

  it('Firestore Timestamp 또는 Date 객체도 toKstDateString으로 KST 날짜 변환', () => {
    const orders = [
      { id: 'ord_ts', client_name: '고객T', total_amount: 100000, due_date: { toDate: () => new Date('2026-09-24T16:00:00Z') } },
      { id: 'ord_date', client_name: '고객D', total_amount: 100000, due_date: new Date('2026-09-24T16:00:00Z') },
    ];
    const result = computeArAging(orders, [], TODAY);
    expect(result.orders[0].dueDate).toBe('2026-09-25');
    expect(result.orders[1].dueDate).toBe('2026-09-25');
  });
});
