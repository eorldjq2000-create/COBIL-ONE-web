import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// 시계 고정 — 고정 날짜(2026-11-01 등) 단가 기간이 "오늘 이전 시작 불가" 규칙에 걸리지 않게. 실행 날짜에 따라 깨지던 시험(2026-11 이후 실패)
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-03T03:00:00Z')); });
afterEach(() => { vi.useRealTimers(); });

const state = vi.hoisted(() => ({ store: new Map<string, any>(), sets: [] as { path: string; data: any }[] }));

vi.mock('firebase-admin/firestore', () => {
  const ref = (path: string) => ({
    path, id: path.split('/').pop(),
    collection: (n: string) => col(`${path}/${n}`),
    doc: (id: string) => ref(`${path}/${id}`),
  });
  const col = (path: string) => ({
    doc: (id: string) => ref(`${path}/${id}`),
    collection: (n: string) => col(`${path}/${n}`),
    get: async () => ({
      docs: Array.from(state.store.entries()).filter(([k]) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'))
        .map(([k, v]) => ({ id: k.split('/').pop(), data: () => v })),
    }),
  });
  const snapOf = (r: { path: string; id: string }) => ({ exists: state.store.has(r.path), id: r.id, data: () => state.store.get(r.path) });
  const db = {
    collection: (n: string) => col(n),
    getAll: async (...refs: any[]) => refs.map(snapOf),
    runTransaction: async (fn: (tx: any) => Promise<any>) => fn({
      get: async (r: any) => snapOf(r),
      set: (r: any, data: any) => { state.sets.push({ path: r.path, data }); state.store.set(r.path, { ...(state.store.get(r.path) || {}), ...data }); },
    }),
  };
  return { getFirestore: () => db, FieldValue: { serverTimestamp: () => 'TS' }, FieldPath: { documentId: () => '__name__' } };
});
vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: async () => [{ id: 'ITEM1', data: { sku_code: 'SKU1', item_name: '볼트', price: 100 } }],
}));

import { planGroup, commitImport, previewImport, type ImportRow } from './priceListImport';
import { priceDocId } from '@/lib/sales/clientPrice';

const CC = 'CC1';
const row = (n: number, o: Partial<ImportRow> = {}): ImportRow => ({
  row: n, client_id: 'C1', item_code: 'SKU1', item_name: '볼트', unit_price: 1000, valid_from: '2026-11-01', valid_to: null, ...o,
});
const pid = priceDocId('C1', 'M:SKU1');
const pricePath = `Companies/${CC}/ClientPrices/${pid}`;
const logCount = () => state.sets.filter(s => s.path.includes('/ClientPriceChanges/')).length;

describe('priceListImport — planGroup (순수)', () => {
  it('열린 기간 위에 열린 새 기간 → AUTO_CLOSE + CREATE 2건, rev 는 한 번만 +1', () => {
    const existing = { rev: 1, periods: [{ version: 1, unit_price: 900, valid_from: '2026-01-01', valid_to: null }] };
    const plan = planGroup(existing, [row(2)], 'u1', '2026-10-03');
    expect(plan.logs.map(l => l.action)).toEqual(['AUTO_CLOSE', 'CREATE']);
    expect(plan.rev).toBe(2);
    expect(plan.results[0].status).toBe('update');
  });

  it('같은 기간·단가가 이미 있으면 unchanged, 로그 0건, rev 유지', () => {
    const existing = { rev: 4, periods: [{ version: 4, unit_price: 1000, valid_from: '2026-11-01', valid_to: null }] };
    const plan = planGroup(existing, [row(2)], 'u1', '2026-10-03');
    expect(plan.results[0].status).toBe('unchanged');
    expect(plan.logs).toHaveLength(0);
    expect(plan.rev).toBe(4);
  });

  it('같은 파일에서 앞 행과 겹치는 뒤 행은 ROW_DUPLICATE_PERIOD', () => {
    const second = row(3, { unit_price: 2000, valid_from: '2026-12-01', valid_to: '2027-01-31' });
    const plan = planGroup(null, [row(2, { valid_to: '2026-12-31' }), second], 'u1', '2026-10-03');
    expect(plan.results.map(r => [r.row, r.status, r.code])).toEqual([[2, 'new', undefined], [3, 'error', 'ROW_DUPLICATE_PERIOD']]);
    expect(plan.logs).toHaveLength(1);
  });
});

describe('priceListImport — commit / preview', () => {
  beforeEach(() => {
    state.store.clear();
    state.sets.length = 0;
    state.store.set(`Companies/${CC}/Clients/C1`, { client_name: '가나다상사' });
    state.store.set(`Companies/${CC}/Clients/C2`, { client_name: '동명' });
    state.store.set(`Companies/${CC}/Clients/C3`, { client_name: '동명' });
    state.store.set(`Companies/${CC}/Clients/C9`, { client_name: '폐업사', is_deleted: true });
  });

  it('확정: applied 수 = ClientPriceChanges 로그 수, 재실행하면 전부 unchanged 이고 쓰기 0회 (Review #8)', async () => {
    const r1 = await commitImport(CC, 'u1', [row(2)], false);
    expect(r1).toEqual({ applied: 1, unchanged: 0, failed: [] });
    expect(logCount()).toBe(1);
    state.sets.length = 0;
    const r2 = await commitImport(CC, 'u1', [row(2)], false);
    expect(r2).toEqual({ applied: 0, unchanged: 1, failed: [] });
    expect(state.sets).toHaveLength(0);
  });

  it('AUTO_CLOSE 가 낀 변경은 applied 2 = 로그 2건', async () => {
    state.store.set(pricePath, { rev: 1, periods: [{ version: 1, unit_price: 900, valid_from: '2026-01-01', valid_to: null }] });
    const r = await commitImport(CC, 'u1', [row(2)], false);
    expect(r.applied).toBe(2);
    expect(logCount()).toBe(2);
    expect(state.store.get(pricePath).rev).toBe(2);
  });

  it('base_rev 불일치 → 묶음 전체 PRICE_REV_CONFLICT, 쓰기 0회 (Review #17)', async () => {
    state.store.set(pricePath, { rev: 3, periods: [{ version: 3, unit_price: 900, valid_from: '2026-01-01', valid_to: null }] });
    const r = await commitImport(CC, 'u1', [row(2), row(3, { unit_price: 5000, valid_from: '2027-01-01' })], false, { [pid]: 0 });
    expect(r.applied).toBe(0);
    expect(r.failed.map(f => f.code)).toEqual(['PRICE_REV_CONFLICT', 'PRICE_REV_CONFLICT']);
    expect(state.sets).toHaveLength(0);
  });

  it('동명 거래처·삭제 거래처·마스터에 없는 코드(allowFree=false) 행은 실패하고 쓰기 0회', async () => {
    const r = await commitImport(CC, 'u1', [
      row(2, { client_id: undefined, client_name: '동명' }),
      row(3, { client_id: 'C9' }),
      row(4, { item_code: 'NOPE' }),
    ], false);
    expect(r.failed.map(f => [f.row, f.code])).toEqual([[2, 'CLIENT_AMBIGUOUS'], [3, 'CLIENT_NOT_FOUND'], [4, 'FREE_ITEM_NOT_ALLOWED']]);
    expect(r.applied).toBe(0);
    expect(state.sets).toHaveLength(0);
  });

  it('allowFree=true 면 자체 품목은 F 키로 등록되고 미리보기가 개수를 경고한다', async () => {
    const pv = await previewImport(CC, [row(2, { item_code: 'zz-1' })], true);
    expect(pv.freeCount).toBe(1);
    expect(pv.summary.new).toBe(1);
    expect(pv.results[0].price_id).toBe(priceDocId('C1', 'F:ZZ-1'));
    expect(state.sets).toHaveLength(0);
  });

  it('미리보기는 base_rev 를 돌려주고 쓰기를 하지 않는다', async () => {
    state.store.set(pricePath, { rev: 7, periods: [{ version: 7, unit_price: 900, valid_from: '2026-01-01', valid_to: null }] });
    const pv = await previewImport(CC, [row(2)], false);
    expect(pv.results[0]).toMatchObject({ status: 'update', base_rev: 7, price_id: pid });
    expect(state.sets).toHaveLength(0);
  });
});
