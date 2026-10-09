import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { terminateContract } from './salesContractTerminate';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' },
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({}),
}));

describe('terminateContract — 트랜잭션·멱등·검증·쓰기 단언', () => {
  const today = '2026-10-15';
  const auth = { uid: 'u1', company_code: 'CC1', userData: { role: 'master', company_code: 'CC1' } };

  let writesCount = 0;
  const store = new Map<string, any>();

  const createMockDb = () => ({
    collection: (col: string) => ({
      doc: (docId: string) => {
        const p = `${col}/${docId}`;
        return {
          id: docId, path: p,
          collection: (sub: string) => ({
            doc: (subId?: string) => {
              const sid = subId || `auto_${Math.random().toString(36).slice(2, 8)}`;
              const sp = `${p}/${sub}/${sid}`;
              return { id: sid, path: sp };
            },
          }),
        };
      },
    }),
    runTransaction: async (cb: any) => {
      const rawTx = {
        get: async (ref: any) => ({ exists: store.has(ref.path), data: () => store.get(ref.path), id: ref.id, path: ref.path }),
        getAll: async (...refs: any[]) => refs.map(r => ({ exists: store.has(r.path), data: () => store.get(r.path), id: r.id, path: r.path })),
        set: (ref: any, d: any) => { writesCount++; store.set(ref.path, d); },
        update: (ref: any, d: any) => { writesCount++; store.set(ref.path, { ...(store.get(ref.path) || {}), ...d }); },
      };
      const strictTx = createStrictTx(rawTx);
      return await cb(strictTx);
    },
  });

  const setupBaseContract = () => {
    store.set('Companies/CC1', { branch_isolation: false });
    store.set('Companies/CC1/SalesContracts/SC1', {
      contract_no: 'SC-001',
      status: 'ACTIVE',
      valid_from: '2026-10-01',
      valid_to: '2026-10-31',
      lines: [
        { line_no: 1, price_doc_id: 'PD1', price_version: 2 },
        { line_no: 2, price_doc_id: 'PD2', price_version: 1 },
        { line_no: 3, price_doc_id: 'PD3', price_version: 1 },
        { line_no: 4, price_doc_id: 'PD_MISSING', price_version: 1 },
      ],
    });
    store.set('Companies/CC1/ClientPrices/PD1', {
      id: 'PD1', rev: 1,
      periods: [{ version: 2, valid_from: '2026-10-01', valid_to: '2026-10-31', contract_id: 'SC1', unit_price: 1000 }],
    });
    store.set('Companies/CC1/ClientPrices/PD2', {
      id: 'PD2', rev: 1,
      periods: [{ version: 1, valid_from: '2026-10-25', valid_to: '2026-10-31', contract_id: 'SC1', unit_price: 2000 }],
    });
    store.set('Companies/CC1/ClientPrices/PD3', {
      id: 'PD3', rev: 1,
      periods: [
        { version: 1, valid_from: '2026-10-01', valid_to: '2026-10-31', contract_id: 'SC1', unit_price: 3000 },
        { version: 2, valid_from: '2026-11-01', valid_to: null, resumed_by_contract: 'SC1', unit_price: 2500 },
      ],
    });
  };

  beforeEach(() => {
    store.clear();
    writesCount = 0;
    setupBaseContract();
  });

  it('§8-12 해지일 어제 400 TERMINATE_IN_PAST·쓰기 0회', async () => {
    const db = createMockDb();
    await expect(
      terminateContract(db, auth, 'SC1', { terminated_on: '2026-10-14', reason: '조기 해지' }, 'KEY_0001', today)
    ).rejects.toMatchObject({ code: 'TERMINATE_IN_PAST', status: 400 });
    expect(writesCount).toBe(0);
  });

  it('§8-12 해지일 = 종료일 400 TERMINATE_AFTER_END·쓰기 0회', async () => {
    const db = createMockDb();
    await expect(
      terminateContract(db, auth, 'SC1', { terminated_on: '2026-10-31', reason: '만료 당일' }, 'KEY_0002', today)
    ).rejects.toMatchObject({ code: 'TERMINATE_AFTER_END', status: 400 });
    expect(writesCount).toBe(0);
  });

  it('§8-12 사유 공백만 400 INVALID_TERMINATE_REASON·쓰기 0회', async () => {
    const db = createMockDb();
    await expect(
      terminateContract(db, auth, 'SC1', { terminated_on: '2026-10-20', reason: '   ' }, 'KEY_0003', today)
    ).rejects.toMatchObject({ code: 'INVALID_TERMINATE_REASON', status: 400 });
    expect(writesCount).toBe(0);
  });

  it('§8-12 두 번째 해지(다른 키) 409 NOT_ACTIVE·쓰기 0회', async () => {
    const db = createMockDb();
    store.get('Companies/CC1/SalesContracts/SC1').status = 'TERMINATED';
    await expect(
      terminateContract(db, auth, 'SC1', { terminated_on: '2026-10-20', reason: '재해지 시도' }, 'KEY_DIFF_01', today)
    ).rejects.toMatchObject({ code: 'NOT_ACTIVE', status: 409 });
    expect(writesCount).toBe(0);
  });

  it('§8-12 같은 키 다른 본문 409 IDEMPOTENCY_KEY_REUSED·쓰기 0회', async () => {
    const db = createMockDb();
    store.set('Companies/CC1/System_Idempotency_Logs/SAME_KEY_01', {
      action: 'TERMINATE_CONTRACT',
      request_hash: 'different_hash_value',
      result: { contract_id: 'SC1' },
    });
    await expect(
      terminateContract(db, auth, 'SC1', { terminated_on: '2026-10-20', reason: '변경 본문' }, 'SAME_KEY_01', today)
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', status: 409 });
    expect(writesCount).toBe(0);
  });

  it('§8-12 성공: 기간 단축·삭제·재시작 당김·MISSING 줄·쓰기 단언 및 같은 키 재요청', async () => {
    const db = createMockDb();
    const body = { terminated_on: '2026-10-20', reason: '정상 해지 합의' };
    const res = await terminateContract(db, auth, 'SC1', body, 'KEY_SUCCESS_01', today);

    expect(res.contract_id).toBe('SC1');
    expect(res.terminated_on).toBe('2026-10-20');
    expect(res.lines).toEqual([
      { line_no: 1, action: 'SHORTEN' },
      { line_no: 2, action: 'DELETE' },
      { line_no: 3, action: 'SHORTEN' },
      { line_no: 4, action: 'MISSING' },
    ]);

    // 쓰기 개수 단언: 단가표 문서 수(3) + 이력 줄 수(4) + 계약(1) + 멱등(1) = 9
    expect(writesCount).toBe(3 + 4 + 1 + 1);

    // 단가표 검증
    const pd1 = store.get('Companies/CC1/ClientPrices/PD1');
    expect(pd1.periods[0].valid_to).toBe('2026-10-20');

    const pd2 = store.get('Companies/CC1/ClientPrices/PD2');
    expect(pd2.periods).toHaveLength(0); // 시작 전 기간 삭제

    const pd3 = store.get('Companies/CC1/ClientPrices/PD3');
    expect(pd3.periods[1].valid_from).toBe('2026-10-21'); // 재시작일 당김

    const contract = store.get('Companies/CC1/SalesContracts/SC1');
    expect(contract.status).toBe('TERMINATED');
    expect(contract.terminated_on).toBe('2026-10-20');
    expect(contract.terminate_reason).toBe('정상 해지 합의');

    // 같은 키 재요청 → 동일 응답, 추가 쓰기 0회
    const priorWrites = writesCount;
    const res2 = await terminateContract(db, auth, 'SC1', body, 'KEY_SUCCESS_01', today);
    expect(res2).toEqual(res);
    expect(writesCount).toBe(priorWrites);
  });
});
