import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import {
  clearRegistry, getResource, initDefaultResources,
} from '../../src/server/resources';
import { privacyRequestsResource } from '../../src/server/resources/domains/subscription_ai_portal_portal';
import { GET as list, POST as create } from '../../src/app/api/v2/r/[resource]/route';
import { GET as detail } from '../../src/app/api/v2/r/[resource]/[id]/route';
import {
  adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv,
} from './fixtures/pgr3_0_fixture';
import { seedPgr8R4Data } from './fixtures/pgr8_r4_seed';

describe('PGR8-R4 3차: 기본 등록·비밀 설정 표시·이메일 해시', () => {
  let env: TestEnv;
  let token: string;
  let client: Client;
  let partnerId: string;

  beforeAll(async () => {
    env = await initTestDb('pgr8_r4_bundle');
    token = await createTestToken(env.seed.userAId);
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    ({ ediPartnerId: partnerId } = await seedPgr8R4Data(client, env.seed));
    await client.query(
      'UPDATE app.edi_partner SET secret_ref = $1 WHERE id = $2',
      ['vault://edi/bundle-test', partnerId]
    );
    // 별도 자원 등록 없이 운영 API와 같은 기본 등록 경로를 사용한다.
    clearRegistry();
    initDefaultResources();
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it.each(['privacy-requests', 'support-access'])('%s: 기본 등록만으로 목록 API 200', async (resource) => {
    expect(getResource(resource)).not.toBeNull();
    const response = await list(makeReq({
      method: 'GET', url: `/api/v2/r/${resource}`, token,
      companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource }) });
    expect(response.status).toBe(200);
    expect((await response.json()).rows).toEqual([]);
  });

  it.each([false, true])('edi-partners: 목록·상세에 credential_set=%s를 표시하고 secret_ref는 숨긴다', async (credentialSet) => {
    await client.query('UPDATE app.edi_partner SET credential_set = $1 WHERE id = $2', [credentialSet, partnerId]);
    const detailResponse = await detail(makeReq({
      method: 'GET', url: `/api/v2/r/edi-partners/${partnerId}`, token,
      companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'edi-partners', id: partnerId }) });
    expect(detailResponse.status).toBe(200);
    const row = await detailResponse.json();
    expect(row.credential_set).toBe(credentialSet);
    expect(row).not.toHaveProperty('has_secret');
    expect(row).not.toHaveProperty('secret_ref');
    const listResponse = await list(makeReq({
      method: 'GET', url: '/api/v2/r/edi-partners', token,
      companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'edi-partners' }) });
    expect(listResponse.status).toBe(200);
    const listed = (await listResponse.json()).rows.find((item: { id: string }) => item.id === partnerId);
    expect(listed).toMatchObject({ id: partnerId, credential_set: credentialSet });
    expect(listed).not.toHaveProperty('has_secret');
    expect(listed).not.toHaveProperty('secret_ref');
  });

  it('privacy-requests: 원문 이메일 입력은 API 400이고 DB에 저장되지 않는다', async () => {
    const before = await client.query('SELECT count(*) FROM app.privacy_request');
    const response = await create(makeReq({
      method: 'POST', url: '/api/v2/r/privacy-requests', token,
      companyId: env.seed.companyAId,
      body: {
        request_type: 'ACCESS', subject_email_hash: 'customer@example.test',
        due_at: '2026-11-18T00:00:00Z',
      },
    }), { params: Promise.resolve({ resource: 'privacy-requests' }) });
    expect(response.status).toBe(400);
    const after = await client.query('SELECT count(*) FROM app.privacy_request');
    expect(after.rows).toEqual(before.rows);
  });
});

describe('PGR8-R4 3차: subject_email_hash 형식', () => {
  const schema = privacyRequestsResource.createSchema.shape.subject_email_hash;

  it.each(['0'.repeat(64), 'abcdef0123456789'.repeat(4)])('64자리 소문자 hex 허용: %s', (hash) => {
    expect(schema.safeParse(hash).success).toBe(true);
  });

  it.each([
    ['이메일 원문', 'customer@example.test'], ['빈 값', ''], ['null', null],
    ['공백', ' '], ['63자리', 'a'.repeat(63)], ['65자리', 'a'.repeat(65)],
    ['대문자', 'A'.repeat(64)], ['hex 외 문자', 'g'.repeat(64)],
    ['앞 공백', ` ${'a'.repeat(64)}`], ['뒤 공백', `${'a'.repeat(64)} `],
    ['끝 개행', `${'a'.repeat(64)}\n`],
  ])('%s 거부', (_label, hash) => {
    expect(schema.safeParse(hash).success).toBe(false);
  });
});
