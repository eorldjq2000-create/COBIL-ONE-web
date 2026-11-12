import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, createTestToken, makeReq } from './fixtures/pgr3_0_fixture';
import { setPool, closePool } from '../../src/server/db/pool';
import { getAllResources } from '../../src/server/resources';
import { RESOURCE_MODULES } from '../../src/server/modules/resourceModuleMap';
import { ALWAYS_ON_W4_MODULE_IDS } from '../../src/server/modules/catalog';
import { EXPORT_TABLE_MODULES } from '../../src/server/modules/routeModuleMap';
import { ALLOWED_EXPORT_TABLES } from '../../src/app/api/v2/exports/route';
import { GET as getResourceRoute } from '../../src/app/api/v2/r/[resource]/route';
import { POST as confirmDocRoute } from '../../src/app/api/v2/d/[doc]/[id]/confirm/route';
import { GET as getBillingRights } from '../../src/app/api/v2/billing/rights/route';
import { POST as postImports } from '../../src/app/api/v2/imports/route';
import { POST as postExports } from '../../src/app/api/v2/exports/route';
import { GET as getPortalSummary } from '../../src/app/api/v2/portal/summary/route';
import { defineRoute } from '../../src/server/http/defineRoute';

describe('PGR65B: Module Gate PG 통합 시험', { timeout: 180000 }, () => {
  let env: any;
  let admin: Client;
  let tokenA: string;
  let tokenB: string;

  const codeOf = async (res: Response) => {
    try {
      const json = await res.clone().json();
      return json?.error?.code;
    } catch {
      return undefined;
    }
  };

  const MODULE_CODES = ['MODULE_DISABLED', 'MODULE_UNMAPPED', 'MODULE_READ_ONLY', 'MODULE_STATE_UNAVAILABLE'];

  beforeAll(async () => {
    env = await initTestDb('pgr65b_gate');
    admin = new Client({ ...adminConfig, database: env.testDbName });
    await admin.connect();
    tokenA = await createTestToken(env.seed.userAId);
    tokenB = await createTestToken(env.seed.userBId);
    // 회사 B 를 '행 없는 회사'로 만든다
    await admin.query(`DELETE FROM app.company_feature_module WHERE company_id = $1`, [env.seed.companyBId]);
  });

  afterAll(async () => {
    await closePool();
    if (admin) await admin.end();
    if (env?.testDbName) await cleanupTestDb(env.testDbName);
  });

  it('G1 (T2-1 실제 요청, r 전부)', async () => {
    const resources = getAllResources().map((r) => r.name);
    const failedNames: string[] = [];

    for (const name of resources) {
      const isAlwaysOn = ALWAYS_ON_W4_MODULE_IDS.includes(RESOURCE_MODULES[name]);

      const reqB = makeReq({
        method: 'GET',
        url: '/api/v2/r/' + name,
        token: tokenB,
        companyId: env.seed.companyBId,
      });
      const resB = await getResourceRoute(reqB, { params: Promise.resolve({ resource: name }) });
      const codeB = await codeOf(resB);

      if (isAlwaysOn) {
        if (MODULE_CODES.includes(codeB)) {
          failedNames.push(`${name} (companyB expected not in MODULE_CODES, got ${codeB})`);
        }
      } else {
        if (resB.status !== 403 || codeB !== 'MODULE_DISABLED') {
          failedNames.push(`${name} (companyB expected 403 MODULE_DISABLED, got status ${resB.status} code ${codeB})`);
        }
      }

      const reqA = makeReq({
        method: 'GET',
        url: '/api/v2/r/' + name,
        token: tokenA,
        companyId: env.seed.companyAId,
      });
      const resA = await getResourceRoute(reqA, { params: Promise.resolve({ resource: name }) });
      const codeA = await codeOf(resA);
      if (MODULE_CODES.includes(codeA)) {
        failedNames.push(`${name} (companyA expected not in MODULE_CODES, got ${codeA})`);
      }
    }

    expect(failedNames).toEqual([]);
  });

  it('G2 (T2-1 실제 요청, d)', async () => {
    for (const doc of ['purchase-orders', 'purchase-requisitions']) {
      const fakeId = crypto.randomUUID();

      const reqB = makeReq({
        method: 'POST',
        url: `/api/v2/d/${doc}/${fakeId}/confirm`,
        token: tokenB,
        companyId: env.seed.companyBId,
        body: { row_version: 1 },
      });
      const resB = await confirmDocRoute(reqB, { params: Promise.resolve({ doc, id: fakeId }) });
      expect(resB.status).toBe(403);
      expect(await codeOf(resB)).toBe('MODULE_DISABLED');

      const reqA = makeReq({
        method: 'POST',
        url: `/api/v2/d/${doc}/${fakeId}/confirm`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { row_version: 1 },
      });
      const resA = await confirmDocRoute(reqA, { params: Promise.resolve({ doc, id: fakeId }) });
      const codeA = await codeOf(resA);
      expect(MODULE_CODES).not.toContain(codeA);
    }
  });

  it('G3 (T2-2)', async () => {
    let ran = false;
    const probeRoute = defineRoute({
      method: 'GET',
      readOnly: true,
      handler: async () => {
        ran = true;
        return { ok: true };
      },
    });

    const req = makeReq({
      method: 'GET',
      url: '/api/v2/common/test',
      token: tokenA,
      companyId: env.seed.companyAId,
    });
    const res = await probeRoute(req);
    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe('MODULE_UNMAPPED');
    expect(ran).toBe(false);
  });

  it('G4 (T2-3 READ_ONLY)', async () => {
    await admin.query(
      `UPDATE app.company_feature_module SET access_mode = 'READ_ONLY' WHERE company_id = $1 AND module_id = 'I'`,
      [env.seed.companyAId]
    );

    try {
      const getProbe = defineRoute({
        method: 'GET',
        readOnly: true,
        handler: async () => ({ ok: true }),
      });
      const reqGet = makeReq({
        method: 'GET',
        url: '/api/v2/inventory/probe',
        token: tokenA,
        companyId: env.seed.companyAId,
      });
      const resGet = await getProbe(reqGet);
      expect(resGet.status).toBe(200);
      expect(await resGet.json()).toEqual({ ok: true });

      let ran = false;
      const postProbe = defineRoute({
        method: 'POST',
        handler: async () => {
          ran = true;
          return { ok: true };
        },
      });
      const key = `probe-${crypto.randomUUID()}`;
      const reqPost = makeReq({
        method: 'POST',
        url: '/api/v2/inventory/probe',
        token: tokenA,
        companyId: env.seed.companyAId,
        idemKey: key,
        body: {},
      });
      const resPost = await postProbe(reqPost);
      expect(resPost.status).toBe(403);
      expect(await codeOf(resPost)).toBe('MODULE_READ_ONLY');
      expect(ran).toBe(false);

      const outboxRes = await admin.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM app.outbox_event WHERE company_id = $1 AND topic = 'idempotency' AND dedupe_key = $2`,
        [env.seed.companyAId, key]
      );
      expect(outboxRes.rows[0].n).toBe(0);

      const reqItems = makeReq({
        method: 'GET',
        url: '/api/v2/r/items',
        token: tokenA,
        companyId: env.seed.companyAId,
      });
      const resItems = await getResourceRoute(reqItems, { params: Promise.resolve({ resource: 'items' }) });
      expect(MODULE_CODES).not.toContain(await codeOf(resItems));
    } finally {
      await admin.query(
        `UPDATE app.company_feature_module SET access_mode = 'ON' WHERE company_id = $1 AND module_id = 'I'`,
        [env.seed.companyAId]
      );
    }
  });

  it('G5 (T2-4 행 없는 회사 + 늘 켜짐)', async () => {
    const reqRights = makeReq({
      method: 'GET',
      url: '/api/v2/billing/rights',
      token: tokenB,
      companyId: env.seed.companyBId,
    });
    const resRights = await getBillingRights(reqRights);
    expect(MODULE_CODES).not.toContain(await codeOf(resRights));

    const getMeProbe = defineRoute({
      method: 'GET',
      readOnly: true,
      handler: async () => ({ ok: true }),
    });
    const reqMe = makeReq({
      method: 'GET',
      url: '/api/v2/me/probe',
      token: tokenB,
      companyId: env.seed.companyBId,
    });
    const resMe = await getMeProbe(reqMe);
    expect(resMe.status).toBe(200);
    expect(await resMe.json()).toEqual({ ok: true });
  });

  it('G6 (가져오기·내보내기 본문 판정)', async () => {
    const reqImport = makeReq({
      method: 'POST',
      url: '/api/v2/imports',
      token: tokenB,
      companyId: env.seed.companyBId,
      body: {
        target_type: 'journal_entry',
        source_system: 'test',
        file_name: 'a.csv',
        mime: 'text/csv',
        content_base64: 'YQ==',
      },
    });
    const resImport = await postImports(reqImport);
    expect(resImport.status).toBe(403);
    expect(await codeOf(resImport)).toBe('MODULE_DISABLED');

    const reqExport = makeReq({
      method: 'POST',
      url: '/api/v2/exports',
      token: tokenB,
      companyId: env.seed.companyBId,
      body: { scope: { tables: ['shipment'] } },
    });
    const resExport = await postExports(reqExport);
    expect(resExport.status).toBe(403);
    expect(await codeOf(resExport)).toBe('MODULE_DISABLED');

    expect(Object.keys(EXPORT_TABLE_MODULES).sort()).toEqual([...ALLOWED_EXPORT_TABLES].sort());
  });

  it('G7 (포털 U)', async () => {
    setPool({ database: env.testDbName, user: 'postgres' });

    const authUserId = crypto.randomUUID();
    const portalToken = await createTestToken(authUserId);
    const partyId = crypto.randomUUID();

    await admin.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name)
       VALUES ($1, $2, 'PT-P65B', '거래처P65B', '거래처P65B')`,
      [partyId, env.seed.companyAId]
    );

    await admin.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [crypto.randomUUID(), env.seed.companyAId, partyId, authUserId]
    );

    const req1 = makeReq({
      method: 'GET',
      url: '/api/v2/portal/summary',
      token: portalToken,
      companyId: env.seed.companyAId,
    });
    const res1 = await getPortalSummary(req1);
    expect(MODULE_CODES).not.toContain(await codeOf(res1));

    await admin.query(
      `UPDATE app.company_feature_module SET enabled = false WHERE company_id = $1 AND module_id = 'U'`,
      [env.seed.companyAId]
    );
    const req2 = makeReq({
      method: 'GET',
      url: '/api/v2/portal/summary',
      token: portalToken,
      companyId: env.seed.companyAId,
    });
    const res2 = await getPortalSummary(req2);
    expect(res2.status).toBe(403);
    expect(await codeOf(res2)).toBe('MODULE_DISABLED');

    await admin.query(
      `UPDATE app.company_feature_module SET enabled = true, access_mode = 'READ_ONLY' WHERE company_id = $1 AND module_id = 'U'`,
      [env.seed.companyAId]
    );
    const req3 = makeReq({
      method: 'GET',
      url: '/api/v2/portal/summary',
      token: portalToken,
      companyId: env.seed.companyAId,
    });
    const res3 = await getPortalSummary(req3);
    expect(MODULE_CODES).not.toContain(await codeOf(res3));
  });
});
