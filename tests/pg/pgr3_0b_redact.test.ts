import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { z } from 'zod';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
} from './fixtures/pgr3_0_fixture';
import { registerResources, getResource } from '../../src/server/resources';
import { redactRow, toResponseRow } from '../../src/server/resources/redact';
import { GET as getList, POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { GET as getDetail, PATCH as updateResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { Client } from 'pg';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('PGR3-0b: 민감 열 숨김 및 redactRow 검증', () => {
  let env: TestEnv;
  let tokenA: string;

  beforeAll(async () => {
    env = await initTestDb('pgr3_0b_red');
    tokenA = await createTestToken(env.seed.userAId);

    if (!getResource('test-redact-cards')) {
      registerResources([
        {
          name: 'test-redact-cards',
          table: 'corporate_card',
          resourceType: 'party',
          module: 'F',
          hiddenColumns: ['masked_card_no'],
          createSchema: z.object({ card_token: z.string(), masked_card_no: z.string() }),
          updateSchema: z.object({ masked_card_no: z.string().optional() }),
          listColumns: ['status'],
        },
      ]);
    }
  });

  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('redactRow 단위 테스트: regex 및 hiddenColumns 민감 키 제거 검증', () => {
    const def = {
      name: 'test-unit',
      table: 'dummy',
      resourceType: 'party',
      createSchema: z.object({}),
      listColumns: [],
      hiddenColumns: ['custom_hidden', 'another_secret_field'],
    };
    const row = {
      id: 'uuid-1',
      legal_name: '정상열',
      encrypted_bank_account: '0x1234',
      card_encrypted: 'cipher',
      token_hash: 'hashval',
      source_hash: 'srchash',
      secret_key: 'topsecret',
      user_password: 'pass',
      card_token: 'tok_abc',
      private_key: 'keydata',
      api_key: 'apikey123',
      API_KEY_UPPER: 'upper',
      custom_hidden: 'hidden_val',
      another_secret_field: 'hidden_val2',
      status: 'ACTIVE',
      row_version: '1',
    };

    const redacted = redactRow(def, row);
    expect(redacted.id).toBe('uuid-1');
    expect(redacted.legal_name).toBe('정상열');
    expect(redacted.status).toBe('ACTIVE');
    expect(redacted.row_version).toBe('1');

    ['encrypted_bank_account', 'card_encrypted', 'token_hash', 'source_hash',
     'secret_key', 'user_password', 'card_token', 'private_key', 'api_key',
     'API_KEY_UPPER', 'custom_hidden', 'another_secret_field'
    ].forEach((k) => expect(redacted).not.toHaveProperty(k));

    expect(toResponseRow(def, row)).toEqual(redacted);
    expect(row.card_token).toBe('tok_abc');
  });

  it('생성·멱등재응답·목록·단건·수정 응답에서 민감 열 및 hiddenColumns 제거 검증', async () => {
    const idemKey = `idem-${crypto.randomUUID()}`;
    const tokenVal = `tok_${crypto.randomBytes(4).toString('hex')}`;
    const cardNo = '1234-****-****-5678';

    const assertNoSensitive = (obj: any) => {
      expect(obj).not.toHaveProperty('card_token');
      expect(obj).not.toHaveProperty('masked_card_no');
    };

    const createReq = makeReq({
      method: 'POST',
      url: '/api/v2/r/test-redact-cards',
      token: tokenA,
      companyId: env.seed.companyAId,
      idemKey,
      body: { card_token: tokenVal, masked_card_no: cardNo },
    });
    const createRes = await createResource(createReq, {
      params: Promise.resolve({ resource: 'test-redact-cards' }),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.id).toBeDefined();
    assertNoSensitive(created);

    const cardId = created.id;

    // 멱등 재호출 시 캐시 응답에서도 민감 열 숨김 유지 검증
    const replayReq = makeReq({
      method: 'POST',
      url: '/api/v2/r/test-redact-cards',
      token: tokenA,
      companyId: env.seed.companyAId,
      idemKey,
      body: { card_token: tokenVal, masked_card_no: cardNo },
    });
    const replayRes = await createResource(replayReq, {
      params: Promise.resolve({ resource: 'test-redact-cards' }),
    });
    expect(replayRes.status).toBe(201);
    const replayed = await replayRes.json();
    expect(replayed.id).toBe(cardId);
    assertNoSensitive(replayed);

    // 목록 응답 검증
    const listRes = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/test-redact-cards',
        token: tokenA,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ resource: 'test-redact-cards' }) }
    );
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    const found = listData.rows.find((r: any) => r.id === cardId);
    expect(found).toBeDefined();
    assertNoSensitive(found);

    // 단건 응답 검증 (SELECT * 기반임에도 숨김 처리)
    const detailRes = await getDetail(
      makeReq({
        method: 'GET',
        url: `/api/v2/r/test-redact-cards/${cardId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ resource: 'test-redact-cards', id: cardId }) }
    );
    expect(detailRes.status).toBe(200);
    const detailData = await detailRes.json();
    expect(detailData.id).toBe(cardId);
    assertNoSensitive(detailData);

    // PATCH 수정 응답 검증
    const patchRes = await updateResource(
      makeReq({
        method: 'PATCH',
        url: `/api/v2/r/test-redact-cards/${cardId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { row_version: 1, masked_card_no: '9999-****-****-0000' },
      }),
      { params: Promise.resolve({ resource: 'test-redact-cards', id: cardId }) }
    );
    expect(patchRes.status).toBe(200);
    const patchData = await patchRes.json();
    expect(patchData.row_version).toBe('2');
    assertNoSensitive(patchData);

    // 실제 DB에는 데이터가 안전하게 저장되어 있는지 직접 확인
    const dbClient = new Client({ ...adminConfig, database: env.testDbName });
    await dbClient.connect();
    const dbCheck = await dbClient.query('SELECT card_token, masked_card_no FROM app.corporate_card WHERE id = $1', [cardId]);
    await dbClient.end();
    expect(dbCheck.rows[0].card_token).toBe(tokenVal);
    expect(dbCheck.rows[0].masked_card_no).toBe('9999-****-****-0000');
  });
});
