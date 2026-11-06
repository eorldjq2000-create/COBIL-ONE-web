import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  adminConfig,
  TestEnv,
} from './fixtures/pgr3_0_fixture';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import {
  GET as getDetail,
  PATCH as updateResource,
} from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';

describe('PGR3-0: Security & Cross-Tenant Isolation', () => {
  let env: TestEnv;
  let tokenA: string;
  let readOnlyToken: string;
  let companyBPartyId: string;
  let companyBItemId: string;

  beforeAll(async () => {
    env = await initTestDb('sec_iso');
    tokenA = await createTestToken(env.seed.userAId);
    readOnlyToken = await createTestToken(env.readOnlyUserAuthId);

    // 회사 B 소속 party 및 item 직접 생성
    companyBPartyId = crypto.randomUUID();
    companyBItemId = crypto.randomUUID();
    const directClient = new Client({
      ...adminConfig,
      database: env.testDbName,
    });
    await directClient.connect();
    await directClient.query(
      `INSERT INTO app.party (
        id, company_id, party_code, legal_name, normalized_name, status
      ) VALUES ($1, $2, 'PT-COMP-B', '회사B거래처', '회사b거래처', 'ACTIVE')`,
      [companyBPartyId, env.seed.companyBId]
    );

    const uomBId = crypto.randomUUID();
    await directClient.query(
      `INSERT INTO app.uom (id, company_id, code, name, dimension) VALUES ($1, $2, 'EA-B', '개B', 'COUNT')`,
      [uomBId, env.seed.companyBId]
    );
    await directClient.query(
      `INSERT INTO app.item (
        id, company_id, sku, name, base_uom_id, status
      ) VALUES ($1, $2, 'SKU-COMP-B', '회사B품목', $3, 'DRAFT')`,
      [companyBItemId, env.seed.companyBId, uomBId]
    );
    await directClient.end();
  });

  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('격리: 회사 A 토큰으로 회사 B 데이터 GET/PATCH/transition 요청 시 404 및 쓰기 0건', async () => {
    const getRes = await getDetail(
      makeReq({
        method: 'GET',
        url: `/api/v2/r/parties/${companyBPartyId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ resource: 'parties', id: companyBPartyId }) }
    );
    expect(getRes.status).toBe(404);

    const patchRes = await updateResource(
      makeReq({
        method: 'PATCH',
        url: `/api/v2/r/parties/${companyBPartyId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { row_version: 1, trade_name: '해킹상호' },
      }),
      { params: Promise.resolve({ resource: 'parties', id: companyBPartyId }) }
    );
    expect(patchRes.status).toBe(404);

    const trRes = await transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/items/${companyBItemId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { from: 'DRAFT', to: 'ACTIVE' },
      }),
      { params: Promise.resolve({ resource: 'items', id: companyBItemId }) }
    );
    expect(trRes.status).toBe(404);

    // DB 쓰기 0 단언
    const verifier = new Client({ ...adminConfig, database: env.testDbName });
    await verifier.connect();
    const partyRow = await verifier.query(
      'SELECT trade_name, row_version FROM app.party WHERE id = $1',
      [companyBPartyId]
    );
    const itemRow = await verifier.query(
      'SELECT status, row_version FROM app.item WHERE id = $1',
      [companyBItemId]
    );
    await verifier.end();

    expect(partyRow.rows[0].trade_name).toBeNull();
    expect(partyRow.rows[0].row_version).toBe('1');
    expect(itemRow.rows[0].status).toBe('DRAFT');
    expect(itemRow.rows[0].row_version).toBe('1');
  });

  it('권한: read 권한만 있는 멤버 POST -> 403 및 쓰기 0건', async () => {
    const code = `PT-NOPERM-${crypto.randomBytes(3).toString('hex')}`;
    const res = await createResource(
      makeReq({
        method: 'POST',
        url: '/api/v2/r/parties',
        token: readOnlyToken,
        companyId: env.seed.companyAId,
        body: { party_code: code, legal_name: '무권한 생성' },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(res.status).toBe(403);

    // DB 쓰기 0 단언
    const verifier = new Client({ ...adminConfig, database: env.testDbName });
    await verifier.connect();
    const countRes = await verifier.query(
      'SELECT count(*)::int as cnt FROM app.party WHERE party_code = $1',
      [code]
    );
    await verifier.end();
    expect(countRes.rows[0].cnt).toBe(0);
  });
});
