import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import {
  deactivateContract,
  listContracts,
  saveContract,
  updateContract,
} from './carrierContracts';

vi.mock('./carrierContractCheck', () => ({
  checkContractApproval: vi.fn().mockResolvedValue({
    status: 200,
    body: { approval: 'APPROVED', approval_message: '승인됨' },
  }),
}));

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
        get: async () => {
          const prefix = `${col}/${id}/${sub}/`;
          const docs: any[] = [];
          for (const [k, v] of store.entries()) {
            if (k.startsWith(prefix)) docs.push({ id: k.slice(prefix.length), data: () => v });
          }
          return { docs };
        },
      }),
    }),
  }),
  runTransaction: async (fn: any) => {
    const rawTx = {
      get: async (ref: any) => ({ exists: store.has(ref.path), data: () => store.get(ref.path) }),
      set: (ref: any, d: any, opts?: any) => {
        onWrite?.();
        if (opts?.merge && store.has(ref.path)) store.set(ref.path, { ...store.get(ref.path), ...d });
        else store.set(ref.path, d);
      },
      update: (ref: any, d: any) => { onWrite?.(); store.set(ref.path, { ...store.get(ref.path), ...d }); },
    };
    return fn(createStrictTx(rawTx));
  },
});

const actor = { uid: 'user_admin', company_code: 'COMP_A' };
const validSender = { name: '홍길동', phone: '010-1234-5678', zip: '06000', address: '서울시 강남구 테헤란로 123' };
const sampleBody = {
  carrier_code: 'CJ',
  issuer: 'goodsflow',
  biz_reg_no: '123-45-67890',
  contract_code: 'CJ-123456-ABC',
  sender: validSender,
  default_fare_type: 'CREDIT',
};

describe('carrierContracts service', () => {
  let store: Map<string, any>;
  let writes: number;
  let db: any;

  beforeEach(() => {
    store = new Map();
    writes = 0;
    db = createMockDb(store, () => { writes++; });
    vi.clearAllMocks();
  });

  it('계약 저장 성공 시 201 및 마스킹 응답', async () => {
    const res = await saveContract(db, actor, sampleBody, 'idempotency-key-0001');
    expect(res.status).toBe(201);
    expect(res.body.carrier_code).toBe('CJ');
    expect(res.body.biz_reg_no).toBe('123****890');
    expect(res.body.contract_code).toBe('CJ*********BC');
    expect(res.body.has_secret).toBe(false);
  });

  it('멱등: 같은 키 + 같은 본문 → 같은 응답 및 쓰기 0', async () => {
    await saveContract(db, actor, sampleBody, 'idempotency-key-0002');
    const writesBefore = writes;
    const replayRes = await saveContract(db, actor, sampleBody, 'idempotency-key-0002');
    expect(replayRes.status).toBe(200);
    expect(writes).toBe(writesBefore);
  });

  it('멱등: 같은 키 + 다른 본문 → 409 IDEMPOTENCY_KEY_REUSED (쓰기 0)', async () => {
    await saveContract(db, actor, sampleBody, 'idempotency-key-0003');
    const writesBefore = writes;
    const diffBody = { ...sampleBody, contract_code: 'CJ-999999-XYZ' };
    const res = await saveContract(db, actor, diffBody, 'idempotency-key-0003');
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(writes).toBe(writesBefore);
  });

  it('헤더가 15자 미만이면 400 INVALID_IDEMPOTENCY_KEY 및 쓰기 0', async () => {
    const writesBefore = writes;
    const res = await saveContract(db, actor, sampleBody, 'short-key-1234');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('INVALID_IDEMPOTENCY_KEY');
    expect(writes).toBe(writesBefore);
  });

  it('이미 active인 계약이 있으면 409 CONTRACT_EXISTS', async () => {
    await saveContract(db, actor, sampleBody, 'idempotency-key-0004');
    const res = await saveContract(db, actor, sampleBody, 'idempotency-key-0005');
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('CONTRACT_EXISTS');
  });

  it('해지(active: false)된 계약은 덮어 다시 등록 가능', async () => {
    await saveContract(db, actor, sampleBody, 'idempotency-key-0006');
    await deactivateContract(db, actor, 'CJ');
    const res = await saveContract(db, actor, sampleBody, 'idempotency-key-0007');
    expect(res.status).toBe(201);
    expect(res.body.active).toBe(true);
  });

  it('수정(PATCH): updated_at 불일치 시 409 CONTRACT_CHANGED', async () => {
    await saveContract(db, actor, sampleBody, 'idempotency-key-0008');
    const res = await updateContract(db, actor, 'CJ', { updated_at: '2020-01-01', sender: validSender });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('CONTRACT_CHANGED');
  });

  it('수정(PATCH): 핵심값(contract_code) 변경 시 approval PENDING으로 전이', async () => {
    const createRes = await saveContract(db, actor, sampleBody, 'idempotency-key-0009');
    const res = await updateContract(db, actor, 'CJ', {
      updated_at: createRes.body.updated_at,
      contract_code: 'NEW-CODE-1234',
    });
    expect(res.status).toBe(200);
    expect(res.body.approval).toBe('PENDING');
  });

  it('수정(PATCH): sender만 변경 시 승인 상태 유지', async () => {
    const createRes = await saveContract(db, actor, sampleBody, 'idempotency-key-0010');
    const p = 'Companies/COMP_A/CarrierContracts/CJ';
    store.set(p, { ...store.get(p), approval: 'APPROVED' });

    const res = await updateContract(db, actor, 'CJ', {
      updated_at: createRes.body.updated_at,
      sender: { ...validSender, address_detail: '5층' },
    });
    expect(res.status).toBe(200);
    expect(res.body.approval).toBe('APPROVED');
  });

  it('해지: in_flight > 0 이면 409 ISSUES_IN_PROGRESS 거부 및 쓰기 0', async () => {
    await saveContract(db, actor, sampleBody, 'idempotency-key-0011');
    const p = 'Companies/COMP_A/CarrierContracts/CJ';
    store.set(p, { ...store.get(p), in_flight: 1 });
    const writesBefore = writes;

    const res = await deactivateContract(db, actor, 'CJ');
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('ISSUES_IN_PROGRESS');
    expect(writes).toBe(writesBefore);
  });

  it('목록 조회: JSON 문자열에 secret_enc 키 0회 및 계약코드 원문 노출 없음', async () => {
    await saveContract(db, actor, sampleBody, 'idempotency-key-0012');
    const p = 'Companies/COMP_A/CarrierContracts/CJ';
    store.set(p, { ...store.get(p), secret_enc: 'dummy_secret_value' });

    const list = await listContracts(db, actor);
    expect(list.length).toBe(1);
    const jsonStr = JSON.stringify(list);
    expect(jsonStr).not.toContain('secret_enc');
    expect(jsonStr).not.toContain('dummy_secret_value');
    expect(jsonStr).not.toContain('CJ-123456-ABC');
    expect(list[0].has_secret).toBe(true);
  });

  it('같은 키를 다른 operation 문서 ID 가 쓰고 있어도 충돌 없음', async () => {
    store.set('Companies/COMP_A/System_Idempotency_Logs/parcel_issue_other_hash', {
      operation: 'parcel_issue',
      schema: 'parcel_v1',
      request_hash: 'other_hash',
      response: { ok: true },
      state: 'DONE',
    });
    const res = await saveContract(db, actor, sampleBody, 'shared-idempotency-key-001');
    expect(res.status).toBe(201);
  });
});
