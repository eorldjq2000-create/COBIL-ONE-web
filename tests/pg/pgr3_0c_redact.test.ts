import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { z } from 'zod';
import { Client } from 'pg';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
  adminConfig,
} from './fixtures/pgr3_0_fixture';
import { registerResources, getResource } from '../../src/server/resources';
import { redactRow, SENSITIVE_KEY_REGEX } from '../../src/server/resources/redact';
import { GET as getList } from '../../src/app/api/v2/r/[resource]/route';
import { GET as getDetail } from '../../src/app/api/v2/r/[resource]/[id]/route';

describe('PGR3-0c: 민감 열 숨김 규칙 보강 (cipher, hmac, ssn 등)', () => {
  let env: TestEnv;
  let tokenA: string;
  let bankAccountId: string;

  beforeAll(async () => {
    env = await initTestDb('pgr3_0c_red');
    tokenA = await createTestToken(env.seed.userAId);

    if (!getResource('test-bank-accounts-pgr3-0c')) {
      registerResources([
        {
          name: 'test-bank-accounts-pgr3-0c',
          table: 'party_bank_account',
          resourceType: 'party',
          module: 'I',
          readOnly: true,
          createSchema: z.object({}).strict(),
          listColumns: ['bank_code', 'masked_account', 'account_ciphertext', 'account_hmac'],
          statusColumn: 'status',
        },
      ]);
    }

    const client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    bankAccountId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.party_bank_account (
        id, company_id, party_id, bank_code,
        account_ciphertext, account_hmac, masked_account, key_version, status, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        bankAccountId,
        env.seed.companyAId,
        env.seed.partyId,
        '004',
        Buffer.from('cipher_secret_data'),
        Buffer.from('hmac_secret_data'),
        '123-****-789',
        'v1',
        'ACTIVE',
        env.seed.memberAId,
      ]
    );
    await client.end();
  });

  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('기본 정규식 SENSITIVE_KEY_REGEX 에 추가 민감 키워드가 매칭된다', () => {
    const sensitiveKeys = [
      'account_ciphertext',
      'email_ciphertext',
      'account_hmac',
      'user_ssn',
      'resident_reg_no',
      'customer_rrn',
      'account_no',
      'account_number',
      'card_no',
    ];
    for (const key of sensitiveKeys) {
      expect(SENSITIVE_KEY_REGEX.test(key)).toBe(true);
    }
  });

  it('party_bank_account 자원의 목록 및 단건 응답에서 ciphertext 와 hmac 열이 제거된다', async () => {
    // 1. 목록 조회
    const listReq = makeReq({
      method: 'GET',
      url: '/api/v2/r/test-bank-accounts-pgr3-0c',
      token: tokenA,
      companyId: env.seed.companyAId,
    });
    const listRes = await getList(listReq, {
      params: Promise.resolve({ resource: 'test-bank-accounts-pgr3-0c' }),
    });
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.rows.length).toBeGreaterThanOrEqual(1);
    const row = listBody.rows.find((r: any) => r.id === bankAccountId);
    expect(row).toBeDefined();
    expect(row.bank_code).toBe('004');
    expect(row.masked_account).toBe('123-****-789');
    expect(row).not.toHaveProperty('account_ciphertext');
    expect(row).not.toHaveProperty('account_hmac');

    // 2. 단건 조회
    const getReq = makeReq({
      method: 'GET',
      url: `/api/v2/r/test-bank-accounts-pgr3-0c/${bankAccountId}`,
      token: tokenA,
      companyId: env.seed.companyAId,
    });
    const getRes = await getDetail(getReq, {
      params: Promise.resolve({ resource: 'test-bank-accounts-pgr3-0c', id: bankAccountId }),
    });
    expect(getRes.status).toBe(200);
    const detailBody = await getRes.json();
    expect(detailBody.id).toBe(bankAccountId);
    expect(detailBody.bank_code).toBe('004');
    expect(detailBody.masked_account).toBe('123-****-789');
    expect(detailBody).not.toHaveProperty('account_ciphertext');
    expect(detailBody).not.toHaveProperty('account_hmac');
  });
});
