import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import {
  initTestDb, cleanupTestDb, createTestToken, makeReq, TestEnv, adminConfig,
} from './fixtures/pgr3_0_fixture';
import { seedPgr8R4Data } from './fixtures/pgr8_r4_seed';
import { GET as getList, POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { GET as getDetail, PATCH as updateResource } from '../../src/app/api/v2/r/[resource]/[id]/route';

describe('PGR8-R4: edi-partners 자원 및 열 보강 테스트', () => {
  let env: TestEnv;
  let tokenA: string;
  let client: Client;
  let createdPartnerId: string;
  let companyBPartnerId: string;

  beforeAll(async () => {
    env = await initTestDb('pgr8_r4_edi');
    tokenA = await createTestToken(env.seed.userAId);

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedPgr8R4Data(client, env.seed);

    // 회사 B 데이터 시드 (격리 테스트용)
    companyBPartnerId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.edi_partner (
        id, company_id, party_id, partner_code, schema_version, status, transport, sender_id, receiver_id
      ) VALUES ($1, $2, $3, 'EDI-COMP-B', '1.0', 'ACTIVE', 'SFTP', 'SND-B', 'RCV-B')`,
      [companyBPartnerId, env.seed.companyBId, crypto.randomUUID()]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 생성 201: 통신 방식, 식별자, format, require_lot, secret_ref 포함하여 생성', async () => {
    const body = {
      party_id: env.seed.partyId,
      partner_code: 'EDI-TEST-001',
      schema_version: 'X12_004010',
      transport: 'SFTP',
      sender_id: 'SENDER123',
      receiver_id: 'RECEIVER456',
      format: 'X12_004010',
      require_lot: true,
      default_branch_uid: 'br-hq-01',
      sftp: {
        host: 'sftp.example.com',
        port: 22,
        user: 'ediuser',
        path_in: '/in',
        path_out: '/out',
        host_key_sha256: 'SHA256:abcdefghijklmnopqrstuvwxyz01234567890123456=',
      },
      secret_ref: 'vault://secrets/edi/partner-001',
    };

    const req = makeReq({
      method: 'POST',
      url: '/api/v2/r/edi-partners',
      token: tokenA,
      companyId: env.seed.companyAId,
      body,
    });

    const res = await createResource(req, {
      params: Promise.resolve({ resource: 'edi-partners' }),
    });

    expect(res.status).toBe(201);
    const data = await res.json();
    createdPartnerId = data.id;

    expect(data.partner_code).toBe('EDI-TEST-001');
    expect(data.transport).toBe('SFTP');
    expect(data.sender_id).toBe('SENDER123');
    expect(data.receiver_id).toBe('RECEIVER456');
    expect(data.format).toBe('X12_004010');
    expect(data.require_lot).toBe(true);
    expect(data.default_branch_uid).toBe('br-hq-01');
    // 비밀값은 hiddenColumns에 의해 응답에서 미노출되어야 함
    expect(data.secret_ref).toBeUndefined();
  });

  it('2. 목록 200: 목록 응답에 새 열들이 나오고 secret_ref는 제외됨', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/r/edi-partners',
      token: tokenA,
      companyId: env.seed.companyAId,
    });

    const res = await getList(req, {
      params: Promise.resolve({ resource: 'edi-partners' }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.rows.length).toBeGreaterThanOrEqual(1);

    const target = data.rows.find((item: any) => item.id === createdPartnerId);
    expect(target).toBeDefined();
    expect(target.transport).toBe('SFTP');
    expect(target.sender_id).toBe('SENDER123');
    expect(target.receiver_id).toBe('RECEIVER456');
    expect(target.format).toBe('X12_004010');
    expect(target.require_lot).toBe(true);
    expect(target.default_branch_uid).toBe('br-hq-01');
    expect(target.secret_ref).toBeUndefined();
  });

  it('3. 상세 200: 상세 조회 시에도 secret_ref는 응답에 미노출', async () => {
    const req = makeReq({
      method: 'GET',
      url: `/api/v2/r/edi-partners/${createdPartnerId}`,
      token: tokenA,
      companyId: env.seed.companyAId,
    });

    const res = await getDetail(req, {
      params: Promise.resolve({ resource: 'edi-partners', id: createdPartnerId }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.transport).toBe('SFTP');
    expect(data.secret_ref).toBeUndefined();
  });

  it('4. 수정(PATCH) 200: 전송 방식 및 식별자 수정 가능', async () => {
    const body = {
      row_version: 1,
      transport: 'PORTAL',
      sender_id: 'NEWSENDER',
    };

    const req = makeReq({
      method: 'PATCH',
      url: `/api/v2/r/edi-partners/${createdPartnerId}`,
      token: tokenA,
      companyId: env.seed.companyAId,
      body,
    });

    const res = await updateResource(req, {
      params: Promise.resolve({ resource: 'edi-partners', id: createdPartnerId }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.transport).toBe('PORTAL');
    expect(data.sender_id).toBe('NEWSENDER');
  });

  it('5. 테넌트 격리: 회사 A 토큰으로 회사 B 파트너 조회 시 404', async () => {
    const req = makeReq({
      method: 'GET',
      url: `/api/v2/r/edi-partners/${companyBPartnerId}`,
      token: tokenA,
      companyId: env.seed.companyAId,
    });

    const res = await getDetail(req, {
      params: Promise.resolve({ resource: 'edi-partners', id: companyBPartnerId }),
    });

    expect(res.status).toBe(404);
  });
});
