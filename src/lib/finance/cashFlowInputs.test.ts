import { describe, it, expect } from 'vitest';
import { buildCashFlowInputs } from './cashFlowInputs';

describe('buildCashFlowInputs', () => {
  const today = '2026-03-15';

  it('계좌 합·삭제 제외·계좌 0 → missing', () => {
    // 1) 정상 계좌 합산 및 삭제된 계좌 제외
    const res1 = buildCashFlowInputs({
      bankAccounts: [
        { balance: 1000000 },
        { balance: 500000, is_deleted: true },
        { balance: 250000 },
      ],
      today,
    });
    expect(res1.initialCashBalance).toBe(1250000);
    expect(res1.initialCashMissing).toBe(false);
    expect(res1.counts.bankAccounts).toBe(2);

    // 2) 계좌 0개이거나 모두 삭제된 경우 missing = true
    const res2 = buildCashFlowInputs({ bankAccounts: [], today });
    expect(res2.initialCashBalance).toBe(0);
    expect(res2.initialCashMissing).toBe(true);

    const res3 = buildCashFlowInputs({
      bankAccounts: [{ balance: 100000, is_deleted: true }],
      today,
    });
    expect(res3.initialCashBalance).toBe(0);
    expect(res3.initialCashMissing).toBe(true);
  });

  it('AR 잔액(allocated 반영)·완납 제외', () => {
    const res = buildCashFlowInputs({
      receivables: [
        { type: 'SALE', amount: 1000, allocated_amount: 400, client_name: '고객A', occurred_at: '2026-03-01' },
        { type: 'SALE', amount: 500, allocated_amount: 500, client_name: '고객B', occurred_at: '2026-03-01' }, // 완납
        { type: 'SALE', amount: 300, allocated_amount: 0, client_name: '고객C', occurred_at: '2026-03-01' },
      ],
      today,
      arDays: 30,
    });

    expect(res.inflows).toHaveLength(2);
    expect(res.inflows[0].amount).toBe(600);
    expect(res.inflows[0].customerName).toBe('고객A');
    expect(res.inflows[1].amount).toBe(300);
    expect(res.inflows[1].customerName).toBe('고객C');
  });

  it('연체 당김·overdue 합', () => {
    const res = buildCashFlowInputs({
      receivables: [
        // 만기 = 2026-01-01 + 30일 = 2026-01-31 (< today 03-15) -> 연체 당김
        { type: 'SALE', amount: 200, allocated_amount: 0, client_name: '연체고객1', occurred_at: '2026-01-01' },
        // 만기 = 2026-01-10 + 30일 = 2026-02-09 (< today 03-15) -> 연체 당김
        { type: 'SALE', amount: 300, allocated_amount: 0, client_name: '연체고객2', occurred_at: '2026-01-10' },
        // 만기 = 2026-03-01 + 30일 = 2026-03-31 (>= today 03-15) -> 정상 미래
        { type: 'SALE', amount: 1000, allocated_amount: 0, client_name: '정상고객', occurred_at: '2026-03-01' },
      ],
      today,
      arDays: 30,
    });

    expect(res.overdueInflow).toBe(500);
    expect(res.inflows).toHaveLength(3);
    expect(res.inflows[0].dueDate).toBe(today);
    expect(res.inflows[1].dueDate).toBe(today);
    expect(res.inflows[2].dueDate).toBe('2026-03-31');
  });

  it('발생일 없음 → today+arDays', () => {
    const res = buildCashFlowInputs({
      receivables: [
        { type: 'SALE', amount: 777, allocated_amount: 0, client_name: '날짜누락' },
      ],
      today: '2026-03-01',
      arDays: 15,
    });

    expect(res.inflows).toHaveLength(1);
    expect(res.inflows[0].dueDate).toBe('2026-03-16');
    expect(res.inflows[0].amount).toBe(777);
  });

  it('AP category PURCHASE 및 연체 당김', () => {
    const res = buildCashFlowInputs({
      payables: [
        { type: 'PURCHASE', amount: 500, allocated_amount: 100, supplier_name: '매입처1', occurred_at: '2026-01-01' },
        { type: 'PURCHASE', amount: 800, allocated_amount: 0, client_name: '매입처2', occurred_at: '2026-03-01' },
      ],
      today,
      apDays: 30,
    });

    expect(res.outflows).toHaveLength(2);
    expect(res.outflows[0].category).toBe('PURCHASE');
    expect(res.outflows[0].amount).toBe(400);
    expect(res.outflows[0].dueDate).toBe(today); // 01-31 < 03-15 당김
    expect(res.outflows[0].vendorName).toBe('매입처1');

    expect(res.outflows[1].category).toBe('PURCHASE');
    expect(res.outflows[1].amount).toBe(800);
    expect(res.outflows[1].dueDate).toBe('2026-03-31');
    expect(res.outflows[1].vendorName).toBe('매입처2');

    expect(res.overdueOutflow).toBe(400);
  });

  it('대변 미상계 (수금/지급/반품은 차변을 상계하지 않고 카운트만)', () => {
    const res = buildCashFlowInputs({
      receivables: [
        { type: 'SALE', amount: 1000, allocated_amount: 0, client_name: '고객1', occurred_at: '2026-03-10' },
        { type: 'COLLECTION', amount: 400, allocated_amount: 0 },
        { type: 'RETURN', amount: 100, allocated_amount: 0 },
      ],
      payables: [
        { type: 'PURCHASE', amount: 800, allocated_amount: 0, supplier_name: '공급사1', occurred_at: '2026-03-10' },
        { type: 'PAYMENT', amount: 300, allocated_amount: 0 },
        { type: 'RETURN', amount: 50, allocated_amount: 0 },
      ],
      today,
    });

    // SALE, PURCHASE 유입/유출 금액에 영향을 주지 않음
    expect(res.inflows).toHaveLength(1);
    expect(res.inflows[0].amount).toBe(1000);
    expect(res.outflows).toHaveLength(1);
    expect(res.outflows[0].amount).toBe(800);

    // counts 에 미반제 크레딧 건수 기록
    expect(res.counts.unappliedArCredits).toBe(2);
    expect(res.counts.unappliedApCredits).toBe(2);
  });
});
