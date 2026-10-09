import { describe, it, expect } from 'vitest';
import { isLotItem, checkLotOutAllowed, resolveLotWrite } from './lotGuard';

describe('lotGuard (공통 가드 판정 순수 함수)', () => {
  const baseItem = { id: 'IT-1', quantity: 100, lot_assigned_qty: 30, lot_tracked: true, is_food: false };
  const baseLot = { id: 'L1', lot_number: 'LOT-1', lot_scheme: 'V2', lot_remaining_qty: 30, hold_qty: 0, expiration_date: '2026-12-31' };
  const nowMs = Date.UTC(2026, 9, 9, 0, 0, 0); // 2026-10-09

  it('isLotItem 판정: 비LOT 품목, is_food만 켜짐, 카운터만 있음, 불일치 플래그', () => {
    expect(isLotItem({ quantity: 10 })).toBe(false);
    expect(isLotItem({ is_food: true, lot_tracked: false, lot_assigned_qty: 0 })).toBe(true);
    expect(isLotItem({ lot_tracked: false, lot_assigned_qty: 5 })).toBe(true);
    expect(isLotItem({ lot_counter_mismatch: true })).toBe(true);
    const res = resolveLotWrite({ item: { quantity: 10 }, nextQty: 5, nowMs });
    expect(res.isLotItem).toBe(false);
    expect(res.patch).toEqual({});
  });

  it('사전조건 검사: lotPurpose 누락, lotCtx 누락, truncated, 카운터 불일치', () => {
    expect(() => resolveLotWrite({ item: baseItem, nextQty: 90, nowMs })).toThrow('LOT_PURPOSE_REQUIRED');
    expect(() => resolveLotWrite({ item: baseItem, nextQty: 90, lotPurpose: 'SALE', nowMs })).toThrow('LOT_CTX_REQUIRED');
    expect(() => resolveLotWrite({ item: baseItem, nextQty: 90, lotPurpose: 'SALE', lotCtx: { lots: [], truncated: true }, nowMs })).toThrow('LOT_OPEN_LIMIT');
    expect(() => resolveLotWrite({ item: baseItem, nextQty: 90, lotPurpose: 'SALE', lotCtx: { lots: [{ ...baseLot, lot_remaining_qty: 29 }] }, nowMs })).toThrow('LOT_COUNTER_MISMATCH');
    // 불일치 상태라도 수량 증가(LOT 미변경)는 무해하여 통과
    const incRes = resolveLotWrite({ item: { ...baseItem, lot_counter_mismatch: true }, nextQty: 110, nowMs });
    expect(incRes.isLotItem).toBe(true);
  });

  it('필수 조건 ①: 식품 감소의 LOT 선택 직접 강제 및 UNASSIGNED_WRITEOFF 규칙', () => {
    const foodItem = { ...baseItem, is_food: true, quantity: 50, lot_assigned_qty: 30 };
    const ctx = { lots: [{ ...baseLot, lot_remaining_qty: 30 }] };
    // 선택 없음 -> LOT_SELECT_REQUIRED (자동 차감 금지)
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 40, lotPurpose: 'DIRECT_OUT', lotCtx: ctx, nowMs })).toThrow('LOT_SELECT_REQUIRED');
    // d=10 인데 consumes 합=9 or 11 -> 거부
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 40, lotPurpose: 'DIRECT_OUT', lotPlan: { consumes: [{ lot_id: 'L1', qty: 9 }] }, lotCtx: ctx, nowMs })).toThrow('LOT_SELECT_REQUIRED');
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 40, lotPurpose: 'DIRECT_OUT', lotPlan: { consumes: [{ lot_id: 'L1', qty: 11 }] }, lotCtx: ctx, nowMs })).toThrow('LOT_SELECT_REQUIRED');
    // EXTERNAL 에서 unassigned_qty=1 -> LOT_FOOD_UNASSIGNED_BLOCKED
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 40, lotPurpose: 'DIRECT_OUT', lotPlan: { consumes: [{ lot_id: 'L1', qty: 9 }], unassigned_qty: 1 }, lotCtx: ctx, nowMs })).toThrow('LOT_FOOD_UNASSIGNED_BLOCKED');
    // INTERNAL(AUDIT), RELEASE(DISPOSAL) 에서 unassigned_qty=1 -> LOT_SELECT_REQUIRED
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 40, lotPurpose: 'AUDIT', lotPlan: { consumes: [{ lot_id: 'L1', qty: 9 }], unassigned_qty: 1 }, lotCtx: ctx, nowMs })).toThrow('LOT_SELECT_REQUIRED');
    // UNASSIGNED_WRITEOFF 에 consumes 섞음 or unassigned != d -> 거부
    const app = { request_id: 'R1', requested_by: 'U1', approved_by: 'U2', solo: false, active_admin_count: 2 };
    const actor = { uid: 'U2', role: 'admin' };
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 40, lotPurpose: 'UNASSIGNED_WRITEOFF', lotPlan: { consumes: [{ lot_id: 'L1', qty: 1 }], unassigned_qty: 9 }, lotCtx: ctx, actor, approval: app, nowMs })).toThrow('LOT_SELECT_REQUIRED');
    // UNASSIGNED_WRITEOFF 를 비식품에 적용 -> LOT_OP_INVALID
    expect(() => resolveLotWrite({ item: baseItem, nextQty: 40, lotPurpose: 'UNASSIGNED_WRITEOFF', lotPlan: { consumes: [], unassigned_qty: 60 }, lotCtx: { lots: [{ ...baseLot, lot_remaining_qty: 30 }] }, actor, approval: app, nowMs })).toThrow('LOT_OP_INVALID');
    // UNASSIGNED_WRITEOFF 가 Q-A(20) 초과 d=25 -> LOT_ASSIGN_REQUIRED
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 25, lotPurpose: 'UNASSIGNED_WRITEOFF', lotPlan: { consumes: [], unassigned_qty: 25 }, lotCtx: ctx, actor, approval: app, nowMs })).toThrow('LOT_ASSIGN_REQUIRED');
    // 정확한 UNASSIGNED_WRITEOFF 통과
    const wo = resolveLotWrite({ item: foodItem, nextQty: 40, lotPurpose: 'UNASSIGNED_WRITEOFF', lotPlan: { consumes: [], unassigned_qty: 10 }, lotCtx: ctx, actor, approval: app, nowMs });
    expect(wo.movements[0].type).toBe('WRITEOFF_UNASSIGNED');
  });

  it('필수 조건 ②: 식품 관대 목적 2인 승인 및 1인 회사 단독 승인(48A)', () => {
    const foodItem = { ...baseItem, is_food: true, quantity: 50, lot_assigned_qty: 30 };
    const ctx = { lots: [{ ...baseLot, lot_remaining_qty: 30 }] };
    const plan = { consumes: [{ lot_id: 'L1', qty: 5 }] };
    // approval 누락 -> 409
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 45, lotPurpose: 'ADJUST', lotPlan: plan, lotCtx: ctx, nowMs })).toThrow('LOT_FOOD_APPROVAL_REQUIRED');
    // 본인 승인인데 solo:false -> 거부
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 45, lotPurpose: 'ADJUST', lotPlan: plan, lotCtx: ctx, actor: { uid: 'U1', role: 'admin' }, approval: { request_id: 'R1', requested_by: 'U1', approved_by: 'U1', solo: false, active_admin_count: 2 }, nowMs })).toThrow('LOT_FOOD_APPROVAL_REQUIRED');
    // 본인 승인 solo:true 인데 관리자 2명 -> 거부
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 45, lotPurpose: 'ADJUST', lotPlan: plan, lotCtx: ctx, actor: { uid: 'U1', role: 'admin' }, approval: { request_id: 'R1', requested_by: 'U1', approved_by: 'U1', solo: true, active_admin_count: 2 }, nowMs })).toThrow('LOT_FOOD_APPROVAL_REQUIRED');
    // 본인 승인 solo:true + 관리자 1명 -> 통과
    const soloPass = resolveLotWrite({ item: foodItem, nextQty: 45, lotPurpose: 'ADJUST', lotPlan: plan, lotCtx: ctx, actor: { uid: 'U1', role: 'admin' }, approval: { request_id: 'R1', requested_by: 'U1', approved_by: 'U1', solo: true, active_admin_count: 1 }, nowMs });
    expect(soloPass.patch.lot_assigned_qty).toBe(25);
    // 승인자 불일치 또는 role staff -> 거부
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 45, lotPurpose: 'ADJUST', lotPlan: plan, lotCtx: ctx, actor: { uid: 'U3', role: 'admin' }, approval: { request_id: 'R1', requested_by: 'U1', approved_by: 'U2', solo: false, active_admin_count: 2 }, nowMs })).toThrow('LOT_FOOD_APPROVAL_REQUIRED');
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 45, lotPurpose: 'ADJUST', lotPlan: plan, lotCtx: ctx, actor: { uid: 'U2', role: 'staff' }, approval: { request_id: 'R1', requested_by: 'U1', approved_by: 'U2', solo: false, active_admin_count: 2 }, nowMs })).toThrow('LOT_FOOD_APPROVAL_REQUIRED');
    // 비식품 ADJUST 및 식품 AUDIT / DIRECT_OUT 은 approval 없이 통과
    expect(resolveLotWrite({ item: baseItem, nextQty: 95, lotPurpose: 'ADJUST', lotPlan: plan, lotCtx: ctx, nowMs }).patch.lot_assigned_qty).toBe(25);
    expect(resolveLotWrite({ item: foodItem, nextQty: 45, lotPurpose: 'AUDIT', lotPlan: plan, lotCtx: ctx, nowMs }).patch.lot_assigned_qty).toBe(25);
    expect(resolveLotWrite({ item: foodItem, nextQty: 45, lotPurpose: 'DIRECT_OUT', lotPlan: plan, lotCtx: ctx, nowMs }).patch.lot_assigned_qty).toBe(25);
  });

  it('필수 조건 ③: 입고 후 반품(SUPPLIER_RETURN) 식품의 inbound_refs 대조', () => {
    const foodItem = { ...baseItem, is_food: true, quantity: 50, lot_assigned_qty: 30 };
    const ctx = { lots: [{ ...baseLot, lot_remaining_qty: 30, inbound_refs: [{ ref_id: 'IB-100', qty: 30 }] }] };
    const plan = { consumes: [{ lot_id: 'L1', qty: 5 }] };
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 45, lotPurpose: 'SUPPLIER_RETURN', lotPlan: plan, lotCtx: ctx, nowMs })).toThrow('LOT_RETURN_REF_MISMATCH');
    expect(() => resolveLotWrite({ item: foodItem, nextQty: 45, lotPurpose: 'SUPPLIER_RETURN', lotPlan: plan, lotCtx: ctx, lotRef: { inbound_id: 'IB-999' }, nowMs })).toThrow('LOT_RETURN_REF_MISMATCH');
    const pass = resolveLotWrite({ item: foodItem, nextQty: 45, lotPurpose: 'SUPPLIER_RETURN', lotPlan: plan, lotCtx: ctx, lotRef: { inbound_id: 'IB-100' }, nowMs });
    expect(pass.patch.lot_assigned_qty).toBe(25);
  });

  it('식품 품목: 만료 LOT 반출 허용 및 일반 감소 차단, 옛 LOT 및 품목 수정 차단', () => {
    const foodItem = { ...baseItem, is_food: true };
    const expLot = { ...baseLot, expiration_date: '2026-10-01' };
    expect(() => checkLotOutAllowed('ADJUST', foodItem, expLot, nowMs)).toThrow('LOT_EXPIRED_FOOD');
    expect(() => checkLotOutAllowed('DIRECT_OUT', foodItem, expLot, nowMs)).toThrow('LOT_EXPIRED_FOOD');
    expect(checkLotOutAllowed('DISPOSAL', foodItem, expLot, nowMs)).toBe(true);
    expect(checkLotOutAllowed('SUPPLIER_RETURN', foodItem, expLot, nowMs)).toBe(true);
    expect(checkLotOutAllowed('TEST', foodItem, expLot, nowMs)).toBe(true);
    expect(() => checkLotOutAllowed('DIRECT_OUT', foodItem, { ...expLot, expiration_date: null }, nowMs)).toThrow('LOT_EXPIRED_FOOD');
    expect(() => checkLotOutAllowed('DIRECT_OUT', { ...foodItem, lot_legacy_open: 1 }, baseLot, nowMs)).toThrow('LOT_LEGACY_MIGRATION_REQUIRED');
    expect(checkLotOutAllowed('AUDIT', { ...foodItem, lot_legacy_open: 1 }, baseLot, nowMs)).toBe(true);
    expect(() => checkLotOutAllowed('ITEM_EDIT', foodItem, baseLot, nowMs)).toThrow('LOT_FOOD_USE_ADJUST');
  });

  it('비식품 자동 차감 (D16): 늦은 기한 우선, 보류분 제외, 후보 부족 시 blocked 이유 명시', () => {
    const item = { ...baseItem, quantity: 100, lot_assigned_qty: 80, is_food: false };
    const lots = [
      { id: 'L-EARLY', lot_number: 'EARLY', lot_scheme: 'V2', lot_remaining_qty: 30, hold_qty: 0, expiration_date: '2026-11-01' },
      { id: 'L-LATE', lot_number: 'LATE', lot_scheme: 'V2', lot_remaining_qty: 30, hold_qty: 10, expiration_date: '2026-12-31' }, // 가용 20
      { id: 'L-NOEXP', lot_number: 'NOEXP', lot_scheme: 'V2', lot_remaining_qty: 20, hold_qty: 0, expiration_date: null }, // 가용 20 (가장 늦음)
    ];
    // nextQty=50 -> d=30 필요. NOEXP에서 20, L-LATE에서 10 자동 차감
    const res = resolveLotWrite({ item, nextQty: 50, lotPurpose: 'TRANSFER_OUT', lotCtx: { lots }, nowMs });
    expect(res.patch.lot_assigned_qty).toBe(50);
    const autoMv = res.movements.find(m => m.type === 'AUTO_OUT');
    expect(autoMv.consumes[0].lot_id).toBe('L-NOEXP');
    expect(autoMv.consumes[0].qty).toBe(20);
    expect(autoMv.consumes[1].lot_id).toBe('L-LATE');
    expect(autoMv.consumes[1].qty).toBe(10);
    // SALE 은 자동 차감하지 않고 LOT_SELECT_REQUIRED
    expect(() => resolveLotWrite({ item, nextQty: 50, lotPurpose: 'SALE', lotCtx: { lots }, nowMs })).toThrow('LOT_SELECT_REQUIRED');
  });

  it('비식품 만료 LOT 사유 검증 및 RELEASE 보류분 차감', () => {
    const expLot = { ...baseLot, expiration_date: '2026-10-01' };
    expect(() => checkLotOutAllowed('DIRECT_OUT', baseItem, expLot, nowMs, { actor: { role: 'staff' }, overrideReason: '이유' })).toThrow('LOT_EXPIRED_OVERRIDE_REQUIRED');
    expect(checkLotOutAllowed('DIRECT_OUT', baseItem, expLot, nowMs, { actor: { role: 'admin' }, overrideReason: '관리자 사유 승인' })).toBe(true);
    expect(checkLotOutAllowed('TRANSFER_OUT', baseItem, expLot, nowMs)).toBe(true);

    const heldLot = { ...baseLot, hold_qty: 10 };
    expect(() => checkLotOutAllowed('DIRECT_OUT', baseItem, heldLot, nowMs)).toThrow('LOT_HELD');
    expect(checkLotOutAllowed('DISPOSAL', baseItem, heldLot, nowMs)).toBe(true);
  });
});
