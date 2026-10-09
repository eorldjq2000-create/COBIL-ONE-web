import { describe, it, expect } from 'vitest';
import { computeLotBalance } from './lotBalance';

describe('lotBalance (computeLotBalance 순수 함수)', () => {
  it('A < Q: 미지정 수량이 정상 계산된다', () => {
    const item = {
      quantity: 100,
      lot_assigned_qty: 60,
      is_food: false,
    };
    const lots = [
      { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 60, is_open: true },
    ];
    const res = computeLotBalance(item, lots);
    expect(res.assigned).toBe(60);
    expect(res.unassigned).toBe(40);
    expect(res.unconfirmed_food).toBe(0);
    expect(res.counter_mismatch).toBe(false);
    expect(res.sigma).toBe(60);
  });

  it('A = Q: 미지정 수량이 0이다', () => {
    const item = {
      quantity: 50,
      lot_assigned_qty: 50,
      is_food: false,
    };
    const lots = [
      { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 50, is_open: true },
    ];
    const res = computeLotBalance(item, lots);
    expect(res.assigned).toBe(50);
    expect(res.unassigned).toBe(0);
    expect(res.counter_mismatch).toBe(false);
  });

  it('식품 품목이면 미지정 수량이 unconfirmed_food(식품 미확인 수량)로 표시된다', () => {
    const item = {
      quantity: 80,
      lot_assigned_qty: 30,
      is_food: true,
    };
    const lots = [
      { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 30, is_open: true },
    ];
    const res = computeLotBalance(item, lots);
    expect(res.assigned).toBe(30);
    expect(res.unassigned).toBe(50);
    expect(res.unconfirmed_food).toBe(50);
    expect(res.counter_mismatch).toBe(false);
  });

  it('옛 LOT은 Σ 계산에서 제외된다', () => {
    const item = {
      quantity: 100,
      lot_assigned_qty: 40,
      lot_legacy_open: 2,
    };
    const lots = [
      { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 40, is_open: true },
      // 옛 LOT (lot_scheme 없음 또는 V2 아님)
      { id: 'LEGACY_1', quantity: 30, is_open: true },
      { id: 'LEGACY_2', lot_scheme: 'V1', quantity: 20, is_open: true },
    ];
    const res = computeLotBalance(item, lots);
    expect(res.sigma).toBe(40);
    expect(res.legacy_open).toBe(2);
    expect(res.counter_mismatch).toBe(false);
  });

  it('잔량 0인 LOT은 합산 시 0으로 반영된다', () => {
    const item = {
      quantity: 25,
      lot_assigned_qty: 25,
    };
    const lots = [
      { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 25, is_open: true },
      { id: 'L2', lot_scheme: 'V2', lot_remaining_qty: 0, is_open: false },
    ];
    const res = computeLotBalance(item, lots);
    expect(res.sigma).toBe(25);
    expect(res.counter_mismatch).toBe(false);
  });

  it('카운터와 Σ가 불일치하면 counter_mismatch가 true가 된다', () => {
    const item = {
      quantity: 50,
      lot_assigned_qty: 30, // 카운터는 30인데
    };
    const lots = [
      { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 25 }, // 실제 V2 합은 25
    ];
    const res = computeLotBalance(item, lots);
    expect(res.sigma).toBe(25);
    expect(res.assigned).toBe(30);
    expect(res.counter_mismatch).toBe(true);
  });

  it('lot_counter_mismatch 플래그가 이미 true이면 counter_mismatch는 true가 된다', () => {
    const item = {
      quantity: 50,
      lot_assigned_qty: 30,
      lot_counter_mismatch: true,
    };
    const lots = [
      { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 30 },
    ];
    const res = computeLotBalance(item, lots);
    expect(res.sigma).toBe(30);
    expect(res.counter_mismatch).toBe(true);
  });
});
