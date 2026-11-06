import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
} from './fixtures/pgr3_0_fixture';
import {
  GET as getList,
  POST as createResource,
} from '../../src/app/api/v2/r/[resource]/route';
import {
  GET as getDetail,
  PATCH as updateResource,
} from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';

describe('PGR3-0: Parties Resource Lifecycle', () => {
  let env: TestEnv;
  let tokenA: string;

  beforeAll(async () => {
    env = await initTestDb('parties');
    tokenA = await createTestToken(env.seed.userAId);
  });

  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('parties 생명주기: 생성 201 -> 목록 1건 -> 단건 -> PATCH 200(v2) -> 구버전 PATCH 409 -> cancel 200 -> 기본목록 0건/포함목록 1건 -> 재cancel 409', async () => {
    const partyCode = `PT-${crypto.randomBytes(3).toString('hex')}`;
    const createReq = makeReq({
      method: 'POST',
      url: '/api/v2/r/parties',
      token: tokenA,
      companyId: env.seed.companyAId,
      body: {
        party_code: partyCode,
        legal_name: '  (주)코빌 테크놀로지  ',
        trade_name: '코빌테크',
        tax_number: '1234567890',
      },
    });
    const createRes = await createResource(createReq, {
      params: Promise.resolve({ resource: 'parties' }),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.id).toBeDefined();
    expect(created.party_code).toBe(partyCode);
    expect(created.row_version).toBe('1');
    expect(created.normalized_name).toBe('(주)코빌테크놀로지');

    const partyId = created.id;

    // 목록 조회 (기본 1건)
    const listReq = makeReq({
      method: 'GET',
      url: '/api/v2/r/parties',
      token: tokenA,
      companyId: env.seed.companyAId,
      search: { party_code: partyCode },
    });
    const listRes = await getList(listReq, {
      params: Promise.resolve({ resource: 'parties' }),
    });
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.rows).toHaveLength(1);
    expect(listData.rows[0].id).toBe(partyId);

    // 단건 조회
    const getReq = makeReq({
      method: 'GET',
      url: `/api/v2/r/parties/${partyId}`,
      token: tokenA,
      companyId: env.seed.companyAId,
    });
    const getRes = await getDetail(getReq, {
      params: Promise.resolve({ resource: 'parties', id: partyId }),
    });
    expect(getRes.status).toBe(200);
    const getRow = await getRes.json();
    expect(getRow.id).toBe(partyId);

    // PATCH 수정 (row_version: 1 -> 2)
    const patchReq = makeReq({
      method: 'PATCH',
      url: `/api/v2/r/parties/${partyId}`,
      token: tokenA,
      companyId: env.seed.companyAId,
      body: {
        row_version: 1,
        trade_name: '수정상호',
      },
    });
    const patchRes = await updateResource(patchReq, {
      params: Promise.resolve({ resource: 'parties', id: partyId }),
    });
    expect(patchRes.status).toBe(200);
    const patched = await patchRes.json();
    expect(patched.row_version).toBe('2');
    expect(patched.trade_name).toBe('수정상호');

    // 옛 row_version(1)으로 PATCH 시도 -> 409 VERSION_CONFLICT
    const oldPatchReq = makeReq({
      method: 'PATCH',
      url: `/api/v2/r/parties/${partyId}`,
      token: tokenA,
      companyId: env.seed.companyAId,
      body: {
        row_version: 1,
        trade_name: '다시수정',
      },
    });
    const oldPatchRes = await updateResource(oldPatchReq, {
      params: Promise.resolve({ resource: 'parties', id: partyId }),
    });
    expect(oldPatchRes.status).toBe(409);
    const errBody = await oldPatchRes.json();
    expect(errBody.error?.code).toBe('VERSION_CONFLICT');

    // cancel 200
    const cancelReq = makeReq({
      method: 'POST',
      url: `/api/v2/r/parties/${partyId}/cancel`,
      token: tokenA,
      companyId: env.seed.companyAId,
      body: { reason: '거래처 폐업으로 인한 취소' },
    });
    const cancelRes = await cancelResource(cancelReq, {
      params: Promise.resolve({ resource: 'parties', id: partyId }),
    });
    expect(cancelRes.status).toBe(200);
    const cancelled = await cancelRes.json();
    expect(cancelled.cancelled_at).toBeDefined();
    expect(cancelled.cancel_reason).toBe('거래처 폐업으로 인한 취소');

    // 목록 기본 조회 시 취소 행 제외 (0건)
    const listAfterCancel = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/parties',
        token: tokenA,
        companyId: env.seed.companyAId,
        search: { party_code: partyCode },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(listAfterCancel.status).toBe(200);
    const afterData = await listAfterCancel.json();
    expect(afterData.rows).toHaveLength(0);

    // include_cancelled=true 조회 시 1건 노출
    const listIncludeCancel = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/parties',
        token: tokenA,
        companyId: env.seed.companyAId,
        search: { party_code: partyCode, include_cancelled: true },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(listIncludeCancel.status).toBe(200);
    const incData = await listIncludeCancel.json();
    expect(incData.rows).toHaveLength(1);

    // 이미 취소된 행에 다시 cancel 시도 -> 409
    const reCancelRes = await cancelResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/parties/${partyId}/cancel`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { reason: '중복 취소 시도' },
      }),
      { params: Promise.resolve({ resource: 'parties', id: partyId }) }
    );
    expect(reCancelRes.status).toBe(409);
    const reCancelErr = await reCancelRes.json();
    expect(reCancelErr.error?.code).toBe('ALREADY_CANCELLED');
  });
});
