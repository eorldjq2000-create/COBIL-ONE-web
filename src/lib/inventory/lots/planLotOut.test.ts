import { describe, it, expect } from 'vitest';
import { planLotOut } from './planLotOut';
import { resolveLotWrite } from './lotGuard';

describe('planLotOut (LOT-4 판매 출하 판정 0~10단계 및 우회 방어)', () => {
  const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

  function baseCtx(lots: any[] = [], truncated = false) {
    return { lots, truncated };
  }

  function baseItem(overrides: any = {}) {
    return {
      id: 'item-1',
      quantity: 10,
      lot_assigned_qty: 10,
      lot_tracked: true,
      is_food: false,
      lot_counter_mismatch: false,
      lot_legacy_open: 0,
      ...overrides,
    };
  }

  it('0단계: 열린 LOT 200개 초과(LOT_OPEN_LIMIT) 및 카운터 불일치(LOT_COUNTER_MISMATCH)', () => {
    const item = baseItem();
    expect(() => planLotOut({ item, requestedQty: 1, lotCtx: baseCtx([], true), nowMs })).toThrowError('LOT_OPEN_LIMIT');

    const mismatchItem = baseItem({ lot_counter_mismatch: true });
    expect(() => planLotOut({ item: mismatchItem, requestedQty: 1, lotCtx: baseCtx([]), nowMs })).toThrowError('LOT_COUNTER_MISMATCH');

    const sigmaItem = baseItem({ lot_assigned_qty: 10 });
    const ctxDiff = baseCtx([{ id: 'l1', lot_scheme: 'V2', lot_remaining_qty: 8 }]);
    expect(() => planLotOut({ item: sigmaItem, requestedQty: 1, lotCtx: ctxDiff, nowMs })).toThrowError('LOT_COUNTER_MISMATCH');
  });

  it('1단계: 식품 + 옛 LOT 남음 (u 무관하게 차단 - LOT_LEGACY_MIGRATION_REQUIRED)', () => {
    const foodItem = baseItem({ is_food: true, lot_legacy_open: 1 });
    const lot = { id: 'l1', lot_scheme: 'V2', lot_remaining_qty: 10, expiration_date: '2026-12-31' };
    const lotCtx = baseCtx([lot]);
    // u=0 전량 지정이어도 거부 (1차-2 지적)
    expect(() => planLotOut({ item: foodItem, requestedQty: 5, aggregatedLots: [{ lot_id: 'l1', qty: 5 }], lotCtx, nowMs })).toThrowError('LOT_LEGACY_MIGRATION_REQUIRED');
    // u=1 미지정 있어도 거부
    expect(() => planLotOut({ item: foodItem, requestedQty: 5, aggregatedLots: [{ lot_id: 'l1', qty: 4 }], lotCtx, nowMs })).toThrowError('LOT_LEGACY_MIGRATION_REQUIRED');
  });

  it('2단계: 고른 LOT 유효성 (LOT_INVALID / LOT_SHORT)', () => {
    const lot = { id: 'l1', lot_scheme: 'V2', lot_remaining_qty: 5, expiration_date: '2026-12-31' };
    const lotCtx = baseCtx([lot]);
    const item = baseItem({ lot_assigned_qty: 5, quantity: 5 });

    expect(() => planLotOut({ item, requestedQty: 1, aggregatedLots: [{ lot_id: 'l_unknown', qty: 1 }], lotCtx, nowMs })).toThrowError('LOT_INVALID');
    expect(() => planLotOut({ item, requestedQty: 6, aggregatedLots: [{ lot_id: 'l1', qty: 6 }], lotCtx, nowMs })).toThrowError('LOT_SHORT');
  });

  it('3단계: 보류 / 검사 대기 (LOT_HELD)', () => {
    const lotHeld = { id: 'l1', lot_scheme: 'V2', lot_remaining_qty: 10, quality_status: 'HELD', expiration_date: '2026-12-31' };
    const lotCtx = baseCtx([lotHeld]);
    const item = baseItem({ lot_assigned_qty: 10, quantity: 10 });
    expect(() => planLotOut({ item, requestedQty: 1, aggregatedLots: [{ lot_id: 'l1', qty: 1 }], lotCtx, nowMs })).toThrowError('LOT_HELD');

    const lotPartHeld = { id: 'l2', lot_scheme: 'V2', lot_remaining_qty: 10, hold_qty: 6, expiration_date: '2026-12-31' };
    expect(() => planLotOut({ item, requestedQty: 5, aggregatedLots: [{ lot_id: 'l2', qty: 5 }], lotCtx: baseCtx([lotPartHeld]), nowMs })).toThrowError('LOT_HELD');
  });

  it('4단계: 만료 식품 (LOT_EXPIRED_FOOD)', () => {
    const expiredLot = { id: 'l1', lot_scheme: 'V2', lot_remaining_qty: 10, expiration_date: '2026-10-01' };
    const foodItem = baseItem({ is_food: true, lot_assigned_qty: 10, quantity: 10 });
    // M 권한 및 사유가 있어도 식품 만료는 해제 불가
    expect(() => planLotOut({
      item: foodItem, requestedQty: 1, aggregatedLots: [{ lot_id: 'l1', qty: 1 }],
      lotCtx: baseCtx([expiredLot]), nowMs, actor: { uid: 'u1', role: 'master' }, lot_override_reason: 'reason',
    })).toThrowError('LOT_EXPIRED_FOOD');
  });

  it('5단계: 만료 비식품 (LOT_EXPIRED_OVERRIDE_REQUIRED)', () => {
    const expiredLot = { id: 'l1', lot_scheme: 'V2', lot_remaining_qty: 10, expiration_date: '2026-10-01' };
    const item = baseItem({ is_food: false, lot_assigned_qty: 10, quantity: 10 });

    // 사유 없음
    expect(() => planLotOut({ item, requestedQty: 1, aggregatedLots: [{ lot_id: 'l1', qty: 1 }], lotCtx: baseCtx([expiredLot]), nowMs, actor: { uid: 'u1', role: 'master' } })).toThrowError('LOT_EXPIRED_OVERRIDE_REQUIRED');
    // 권한 W (비관리자)
    expect(() => planLotOut({ item, requestedQty: 1, aggregatedLots: [{ lot_id: 'l1', qty: 1 }], lotCtx: baseCtx([expiredLot]), nowMs, actor: { uid: 'u1', role: 'worker' }, lot_override_reason: 'reason' })).toThrowError('LOT_EXPIRED_OVERRIDE_REQUIRED');
    // M + 사유 -> 통과
    const res = planLotOut({ item, requestedQty: 1, aggregatedLots: [{ lot_id: 'l1', qty: 1 }], lotCtx: baseCtx([expiredLot]), nowMs, actor: { uid: 'u1', role: 'admin' }, lot_override_reason: 'reason' });
    expect(res.ok).toBe(true);
  });

  it('6단계: 미지정 u > 미지정 재고 (LOT_ASSIGN_REQUIRED / LOT_NONE_SELECTABLE)', () => {
    const validLot = { id: 'l1', lot_scheme: 'V2', lot_remaining_qty: 5, expiration_date: '2026-12-31' };
    const item = baseItem({ quantity: 10, lot_assigned_qty: 5 }); // 미지정 재고 = 5
    // 요청 8, 지정 0 -> u=8 > 5
    expect(() => planLotOut({ item, requestedQty: 8, aggregatedLots: [], lotCtx: baseCtx([validLot]), nowMs })).toThrowError('LOT_ASSIGN_REQUIRED');

    // 고를 수 있는 LOT이 전혀 없는 경우 (전부 만료)
    const expLot = { id: 'l2', lot_scheme: 'V2', lot_remaining_qty: 5, expiration_date: '2026-10-01' };
    const foodItem = baseItem({ is_food: true, quantity: 5, lot_assigned_qty: 5 }); // 미지정 0
    expect(() => planLotOut({ item: foodItem, requestedQty: 1, aggregatedLots: [], lotCtx: baseCtx([expLot]), nowMs })).toThrowError('LOT_NONE_SELECTABLE');
  });

  it('7단계: 식품 + u > 0 차단 (LOT_FOOD_UNASSIGNED_BLOCKED)', () => {
    const lot = { id: 'l1', lot_scheme: 'V2', lot_remaining_qty: 10, expiration_date: '2026-12-31' };
    const foodItem = baseItem({ is_food: true, quantity: 20, lot_assigned_qty: 10 });
    // ack나 WARN 정책이 있어도 식품 u>0은 차단
    expect(() => planLotOut({ item: foodItem, requestedQty: 1, aggregatedLots: [], lotCtx: baseCtx([lot]), nowMs, lot_ack_unassigned: true, policy: 'WARN' })).toThrowError('LOT_FOOD_UNASSIGNED_BLOCKED');
    // is_food: true, lot_tracked: false, A=0 우회 시도 차단
    const trickyFood = baseItem({ is_food: true, lot_tracked: false, lot_assigned_qty: 0, quantity: 10 });
    expect(() => planLotOut({ item: trickyFood, requestedQty: 1, aggregatedLots: [], lotCtx: baseCtx([]), nowMs })).toThrowError('LOT_FOOD_UNASSIGNED_BLOCKED');
  });

  it('8단계 & 9단계: 비식품 정책 차단(LOT_UNASSIGNED_BLOCKED) 및 확인 필요(LOT_UNASSIGNED_ACK_REQUIRED)', () => {
    const item = baseItem({ is_food: false, quantity: 20, lot_assigned_qty: 0 });
    // 8단계 BLOCK 정책
    expect(() => planLotOut({ item, requestedQty: 5, aggregatedLots: [], lotCtx: baseCtx([]), nowMs, policy: 'BLOCK' })).toThrowError('LOT_UNASSIGNED_BLOCKED');
    // 비식품 BLOCK 정책이라도 u=0 (전량 LOT 지정)이면 통과
    const lot = { id: 'l1', lot_scheme: 'V2', lot_remaining_qty: 5, expiration_date: '2026-12-31' };
    const resBlockZero = planLotOut({ item: baseItem({ is_food: false, quantity: 5, lot_assigned_qty: 5 }), requestedQty: 5, aggregatedLots: [{ lot_id: 'l1', qty: 5 }], lotCtx: baseCtx([lot]), nowMs, policy: 'BLOCK' });
    expect(resBlockZero.ok).toBe(true);

    // 9단계 ack 없음
    expect(() => planLotOut({ item, requestedQty: 5, aggregatedLots: [], lotCtx: baseCtx([]), nowMs, policy: 'WARN' })).toThrowError('LOT_UNASSIGNED_ACK_REQUIRED');
  });

  it('10단계: 통과 및 resolveLotWrite와의 결과 일치 검증', () => {
    const lot = { id: 'l1', lot_scheme: 'V2', lot_remaining_qty: 10, expiration_date: '2026-12-31' };
    const item = baseItem({ quantity: 10, lot_assigned_qty: 10 });
    const res = planLotOut({ item, requestedQty: 5, aggregatedLots: [{ lot_id: 'l1', qty: 5 }], lotCtx: baseCtx([lot]), nowMs });
    expect(res.ok).toBe(true);
    expect(res.step).toBe(10);
    expect(res.lotPlan).toEqual({ consumes: [{ lot_id: 'l1', qty: 5 }], unassigned_qty: 0 });

    // resolveLotWrite와 동일 판정(일치) 검증
    const writeRes = resolveLotWrite({
      item,
      nextQty: 5,
      prevQty: 10,
      lotPurpose: 'SALE',
      lotPlan: res.lotPlan,
      lotCtx: baseCtx([lot]),
      nowMs,
    });
    expect(writeRes.isLotItem).toBe(true);
  });
});
