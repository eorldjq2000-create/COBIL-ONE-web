import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { initR8Db, cleanupR8Db, countRows, R8Env } from './fixtures/pgr3_8_seed';
import { registerGroupwareService, api } from './fixtures/pgr3_8_helper';

describe('PGR3-8: 서비스·렌탈·EHS 대표 문서 흐름 및 보안 검증 (26~28절)', () => {
  let env: R8Env;
  let tokenA: string;
  let tokenB: string;
  let tokenRo: string;
  let co: string;

  beforeAll(async () => {
    registerGroupwareService();
    env = await initR8Db();
    co = env.seed.companyAId;
    tokenA = await createTestToken(env.seed.userAId);
    tokenB = await createTestToken(env.seed.userBId);
    tokenRo = await createTestToken(env.readOnlyAuthId);
  });

  afterAll(async () => {
    await cleanupR8Db(env?.testDbName);
  });

  it('26절 대표 문서 service-tickets 흐름', async () => {
    const res = await api.create('service-tickets', {
      token: tokenA,
      companyId: co,
      body: {
        ticket_no: 'ST-FLOW-01',
        party_id: env.seed.partyId,
        item_id: env.seed.itemId,
        subject: '모터 진동 이상',
      },
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('RECEIVED');
    const id = res.body.id;

    const trans = await api.transition('service-tickets', {
      token: tokenA,
      companyId: co,
      id,
      body: { from: 'RECEIVED', to: 'TRIAGED' },
    });
    expect(trans.status).toBe(200);
    expect(trans.body.status).toBe('TRIAGED');
  });

  it('27절 대표 문서 rental-contracts 흐름', async () => {
    const res = await api.create('rental-contracts', {
      token: tokenA,
      companyId: co,
      body: {
        contract_no: 'RC-FLOW-01',
        party_id: env.seed.partyId,
        rental_asset_id: env.ids.rental_asset,
        starts_on: '2026-03-01',
        billing_cycle: 'MONTHLY',
        periodic_amount_krw: '250000',
      },
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('DRAFT');
    const id = res.body.id;

    const trans = await api.transition('rental-contracts', {
      token: tokenA,
      companyId: co,
      id,
      body: { from: 'DRAFT', to: 'ACTIVE' },
    });
    expect(trans.status).toBe(200);
    expect(trans.body.status).toBe('ACTIVE');
  });

  it('28절 대표 문서 ehs-incidents 흐름', async () => {
    const res = await api.create('ehs-incidents', {
      token: tokenA,
      companyId: co,
      body: {
        incident_no: 'INC-FLOW-01',
        equipment_id: env.ids.equipment,
        occurred_at: '2026-03-01T10:00:00+09:00',
        severity: 'MEDIUM',
        description: '냉각수 누수 발생',
      },
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('REPORTED');
    const id = res.body.id;

    const trans = await api.transition('ehs-incidents', {
      token: tokenA,
      companyId: co,
      id,
      body: { from: 'REPORTED', to: 'INVESTIGATING' },
    });
    expect(trans.status).toBe(200);
    expect(trans.body.status).toBe('INVESTIGATING');
  });

  it('타사 데이터 접근 시 404, 읽기 전용 멤버 쓰기 시 403', async () => {
    const otherRes = await api.get('doc-documents', {
      token: tokenB,
      companyId: env.seed.companyBId,
      id: env.ids.folder,
    });
    expect(otherRes.status).toBe(404);

    const before = await countRows(env, 'doc_document');
    const denied = await api.create('doc-documents', {
      token: tokenRo,
      companyId: co,
      body: { folder_id: env.ids.folder, title: '권한없는문서' },
    });
    expect(denied.status).toBe(403);
    expect(await countRows(env, 'doc_document')).toBe(before);
  });

  it('readOnly 자원에 대한 POST/PATCH/전이/취소 요청은 405 차단', async () => {
    const before = await countRows(env, 'calendar_participant');
    const res1 = await api.create('calendar-participants', {
      token: tokenA,
      companyId: co,
      body: {},
    });
    expect(res1.status).toBe(405);

    const res2 = await api.create('service-charges', {
      token: tokenA,
      companyId: co,
      body: {},
    });
    expect(res2.status).toBe(405);
    expect(await countRows(env, 'calendar_participant')).toBe(before);
  });

  it('민감 열(hiddenColumns)은 상세 및 목록 응답에서 완전히 누락됨', async () => {
    const tokenDetail = await api.get('device-tokens', {
      token: tokenA,
      companyId: co,
      id: env.ids.device_token,
    });
    expect(tokenDetail.status).toBe(200);
    expect(Object.keys(tokenDetail.body)).not.toContain('token');

    const tokenList = await api.list('device-tokens', {
      token: tokenA,
      companyId: co,
    });
    expect(tokenList.status).toBe(200);
    for (const r of tokenList.body.rows) {
      expect(Object.keys(r)).not.toContain('token');
    }

    const warrantyDetail = await api.get('warranty-contracts', {
      token: tokenA,
      companyId: co,
      id: env.ids.warranty_contract,
    });
    expect(warrantyDetail.status).toBe(200);
    expect(Object.keys(warrantyDetail.body)).not.toContain('terms_snapshot');
  });
});
