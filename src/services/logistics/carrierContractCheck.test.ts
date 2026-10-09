import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { checkContractApproval } from './carrierContractCheck';

const createMockDb = (store: Map<string, any>, onWrite?: () => void) => ({
  collection: (col: string) => ({
    doc: (id: string) => ({
      path: `${col}/${id}`,
      get: async () => ({ exists: store.has(`${col}/${id}`), data: () => store.get(`${col}/${id}`) }),
      collection: (sub: string) => ({
        doc: (subId: string) => ({
          path: `${col}/${id}/${sub}/${subId}`,
          get: async () => ({ exists: store.has(`${col}/${id}/${sub}/${subId}`), data: () => store.get(`${col}/${id}/${sub}/${subId}`) }),
        }),
      }),
    }),
  }),
  runTransaction: async (fn: any) => {
    const rawTx = {
      get: async (ref: any) => ({ exists: store.has(ref.path), data: () => store.get(ref.path) }),
      set: (ref: any, d: any) => { onWrite?.(); store.set(ref.path, d); },
      update: (ref: any, d: any) => { onWrite?.(); store.set(ref.path, { ...store.get(ref.path), ...d }); },
    };
    return fn(createStrictTx(rawTx));
  },
});

const actor = { uid: 'user_admin', company_code: 'COMP_A' };

describe('carrierContractCheck service', () => {
  let store: Map<string, any>;
  let writes: number;
  let db: any;
  const path = 'Companies/COMP_A/CarrierContracts/CJ';

  beforeEach(() => {
    store = new Map();
    writes = 0;
    db = createMockDb(store, () => { writes++; });
    vi.clearAllMocks();
  });

  it('off 모드인 경우: { mode: "off" } 반환 및 쓰기 0', async () => {
    store.set('system_config/global_apis', { parcel_mode: 'off' });
    store.set(path, { carrier_code: 'CJ', issuer: 'goodsflow', contract_code: 'MOCK-OK-1', approval: 'PENDING', updated_at: '2026-10-10' });

    const res = await checkContractApproval(db, actor, 'CJ', { env: { VERCEL_ENV: 'preview' } });
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('off');
    expect(writes).toBe(0);
  });

  it('mock 계약코드 MOCK-OK* 승인 시 APPROVED로 갱신', async () => {
    store.set('system_config/global_apis', { parcel_mode: 'mock' });
    store.set(path, { carrier_code: 'CJ', issuer: 'goodsflow', contract_code: 'MOCK-OK-1', approval: 'PENDING', updated_at: '2026-10-10' });

    const res = await checkContractApproval(db, actor, 'CJ', { env: { VERCEL_ENV: 'preview' } });
    expect(res.status).toBe(200);
    expect(res.body.approval).toBe('APPROVED');
    expect(writes).toBe(1);
    expect(store.get(path).approval).toBe('APPROVED');
  });

  it('mock 계약코드 MOCK-REJ* 반려 시 REJECTED로 갱신', async () => {
    store.set('system_config/global_apis', { parcel_mode: 'mock' });
    store.set(path, { carrier_code: 'CJ', issuer: 'goodsflow', contract_code: 'MOCK-REJ-9', approval: 'PENDING', updated_at: '2026-10-10' });

    const res = await checkContractApproval(db, actor, 'CJ', { env: { VERCEL_ENV: 'preview' } });
    expect(res.status).toBe(200);
    expect(res.body.approval).toBe('REJECTED');
    expect(writes).toBe(1);
  });

  it('60초 이내 재요청 시 캐시 반환 (쓰기 0, 업체 호출 0)', async () => {
    const nowMs = 1700000000000;
    const checkedAtIso = new Date(nowMs - 30000).toISOString();
    store.set('system_config/global_apis', { parcel_mode: 'mock' });
    store.set(path, {
      carrier_code: 'CJ',
      issuer: 'goodsflow',
      contract_code: 'MOCK-OK-1',
      approval: 'APPROVED',
      approval_message: '이미 승인됨',
      approval_checked_at: checkedAtIso,
      updated_at: '2026-10-10',
    });

    const res = await checkContractApproval(db, actor, 'CJ', { nowMs, env: { VERCEL_ENV: 'preview' } });
    expect(res.status).toBe(200);
    expect(res.cached).toBe(true);
    expect(writes).toBe(0);
  });

  it('업체 확인 도중 계약이 변경된 경우: 409 CONTRACT_CHANGED 및 쓰기 0', async () => {
    store.set('system_config/global_apis', { parcel_mode: 'mock' });
    store.set(path, { carrier_code: 'CJ', issuer: 'goodsflow', contract_code: 'MOCK-OK-1', approval: 'PENDING', updated_at: '2026-10-10T00:00:00Z' });

    const customSelect = () => ({
      id: 'mock' as const,
      finalityMinutes: 120,
      async checkContract() {
        store.set(path, { ...store.get(path), updated_at: '2026-10-10T00:01:00Z' });
        return { approval: 'APPROVED' as const, message: 'OK' };
      },
      async issue() { return { ok: true, trackingNumber: '1', issueRef: '1' } as any; },
      async lookup() { return { ok: false, code: 'NOT_FOUND' as const }; },
      async cancel() { return { ok: true as const }; },
    });

    const res = await checkContractApproval(db, actor, 'CJ', {
      env: { VERCEL_ENV: 'preview' },
      selectIssuerFn: customSelect as any,
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('CONTRACT_CHANGED');
    expect(store.get(path).approval).toBe('PENDING');
  });

  it('업체 호출 실패 시 200 기존값 반환 및 쓰기 0', async () => {
    store.set('system_config/global_apis', { parcel_mode: 'mock' });
    store.set(path, { carrier_code: 'CJ', issuer: 'goodsflow', contract_code: 'MOCK-FAIL-1', approval: 'PENDING', updated_at: '2026-10-10' });

    const failingSelect = () => ({
      id: 'mock' as const,
      finalityMinutes: 120,
      async checkContract() { throw new Error('VENDOR_TIMEOUT'); },
      async issue() { return { ok: true, trackingNumber: '1', issueRef: '1' } as any; },
      async lookup() { return { ok: false, code: 'NOT_FOUND' as const }; },
      async cancel() { return { ok: true as const }; },
    });

    const res = await checkContractApproval(db, actor, 'CJ', {
      env: { VERCEL_ENV: 'preview' },
      selectIssuerFn: failingSelect as any,
    });
    expect(res.status).toBe(200);
    expect(res.body.approval).toBe('PENDING');
    expect(res.body.approval_message).toBe('확인 실패, 잠시 후 다시');
    expect(writes).toBe(0);
  });
});
