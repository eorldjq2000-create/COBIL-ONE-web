import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, type PoolClient } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, initTestDb, type TestEnv } from './fixtures/pgr3_0_fixture';
import { getSalesSummary } from '../../src/server/sales/summary';
import { listPortalOrders } from '../../src/server/portal/w4/orders';
import { getPortalSummary } from '../../src/server/portal/w4/summary';
import type { PortalSessionContext } from '../../src/server/portal/w4/types';
import { getAssetsOverview } from '../../src/server/groupware/w4/rental';
import { listActiveSystemNotices } from '../../src/server/operations/w4/notices';
import { listSupportTickets } from '../../src/server/operations/w4/support';
import { listPrivacyRequests } from '../../src/server/operations/w4/privacy';
import { listCompanyInvites } from '../../src/server/portal/w4/invites';

// PGR118: 범용 취소(/api/v2/r/[resource]/[id]/cancel)는 자원에 따라 status 를 그대로 두고 cancelled_at 만 찍는다(PGR119 부터 일부 자원은 CANCELLED 로 바꾼다).
// 직접 쓴 집계·목록 조회가 취소된 행을 빼는지 본다. 각 표에 살아 있는 행 1건과 취소된 행 1건을 넣는다.
describe('PGR118 취소된 행은 요약·목록에서 빠진다', () => {
  let env: TestEnv;
  let client: Client;
  let pc: PoolClient;
  let C: string;
  const id = () => crypto.randomUUID();
  const ids = {
    oppLive: id(), oppGone: id(),
    soLive: id(), soGone: id(), solLive: id(),
    srLive: id(), srGone: id(), srlLive: id(), srlGoneLine: id(), srlOfGone: id(),
    tgLive: id(), tgGone: id(),
    shLive: id(), shGone: id(),
    raLive: id(), raGone: id(), rcLive: id(), rcGone: id(),
    ntLive: id(), ntGone: id(),
    hdLive: id(), hdGone: id(),
    prLive: id(), prGone: id(),
    ivLive: id(), ivGone: id(),
  };
  const cancel = (table: string, rowIds: string[]) =>
    client.query(
      `UPDATE app.${table} SET cancelled_at = clock_timestamp(), cancelled_by = $1, cancel_reason = 'PGR118 시험 취소' WHERE id = ANY($2::uuid[])`,
      [env.seed.memberAId, rowIds]
    );

  beforeAll(async () => {
    env = await initTestDb('pgr118_cancel');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    pc = client as unknown as PoolClient;
    C = env.seed.companyAId;
    const P = env.seed.partyId;

    await client.query(
      `INSERT INTO app.crm_opportunity (id, company_id, opportunity_no, stage, status, expected_amount_krw) VALUES
       ($1, $3, 'OPP-LIVE', 'PROPOSAL', 'OPEN', 1000), ($2, $3, 'OPP-GONE', 'PROPOSAL', 'OPEN', 5000)`,
      [ids.oppLive, ids.oppGone, C]
    );
    await client.query(
      `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status, total_amount_krw) VALUES
       ($1, $3, 'SO-LIVE', $4, CURRENT_DATE, 'APPROVED', 2000), ($2, $3, 'SO-GONE', $4, CURRENT_DATE, 'APPROVED', 7000)`,
      [ids.soLive, ids.soGone, C, P]
    );
    await client.query(
      `INSERT INTO app.sales_order_line (id, company_id, sales_order_id, line_no, item_id, quantity, unit_price)
       VALUES ($1, $2, $3, 1, $4, 10, 100)`,
      [ids.solLive, C, ids.soLive, env.seed.itemId]
    );
    await client.query(
      `INSERT INTO app.sales_return (id, company_id, document_no, sales_order_id, requested_on, status) VALUES
       ($1, $3, 'SR-LIVE', $4, CURRENT_DATE, 'APPROVED'), ($2, $3, 'SR-GONE', $4, CURRENT_DATE, 'APPROVED')`,
      [ids.srLive, ids.srGone, C, ids.soLive]
    );
    await client.query(
      `INSERT INTO app.sales_return_line (id, company_id, sales_return_id, sales_order_line_id, quantity, reason) VALUES
       ($1, $4, $5, $7, 2, '불량'), ($2, $4, $5, $7, 4, '불량'), ($3, $4, $6, $7, 3, '불량')`,
      [ids.srlLive, ids.srlGoneLine, ids.srlOfGone, C, ids.srLive, ids.srGone, ids.solLive]
    );
    await client.query(
      `INSERT INTO app.sales_target (id, company_id, target_year, target_period, target_amount_krw, achieved_amount_krw, status) VALUES
       ($1, $3, 2026, 'Y', 10000, 1000, 'ACTIVE'), ($2, $3, 2026, 'H1', 90000, 9000, 'ACTIVE')`,
      [ids.tgLive, ids.tgGone, C]
    );
    await client.query(
      `INSERT INTO app.shipment (id, company_id, document_no, sales_order_id, status, shipped_at, tracking_no) VALUES
       ($1, $3, 'SH-LIVE', $4, 'SHIPPED', clock_timestamp(), 'TRK-118-1'), ($2, $3, 'SH-GONE', $4, 'SHIPPED', clock_timestamp(), 'TRK-118-2')`,
      [ids.shLive, ids.shGone, C, ids.soLive]
    );
    await client.query(
      `INSERT INTO app.rental_asset (id, company_id, asset_no, item_id, status) VALUES
       ($1, $3, 'RA-LIVE', $4, 'AVAILABLE'), ($2, $3, 'RA-GONE', $4, 'AVAILABLE')`,
      [ids.raLive, ids.raGone, C, env.seed.itemId]
    );
    await client.query(
      `INSERT INTO app.rental_contract (id, company_id, contract_no, party_id, rental_asset_id, starts_on, billing_cycle, periodic_amount_krw, status) VALUES
       ($1, $3, 'RC-LIVE', $4, $5, CURRENT_DATE, 'MONTHLY', 300, 'ACTIVE'), ($2, $3, 'RC-GONE', $4, $6, CURRENT_DATE, 'MONTHLY', 900, 'ACTIVE')`,
      [ids.rcLive, ids.rcGone, C, P, ids.raLive, ids.raGone]
    );
    await client.query(
      `INSERT INTO app.system_notice (id, company_id, title, body, severity, starts_at, status) VALUES
       ($1, $3, '살아 있는 공지', '본문', 'INFO', clock_timestamp() - interval '1 hour', 'ACTIVE'),
       ($2, $3, '취소한 공지', '본문', 'INFO', clock_timestamp() - interval '1 hour', 'ACTIVE')`,
      [ids.ntLive, ids.ntGone, C]
    );
    await client.query(
      `INSERT INTO app.helpdesk_ticket (id, company_id, ticket_no, requester_id, subject, priority, status) VALUES
       ($1, $3, 'HD-LIVE', $4, '살아 있는 문의', 'NORMAL', 'OPEN'), ($2, $3, 'HD-GONE', $4, '취소한 문의', 'NORMAL', 'OPEN')`,
      [ids.hdLive, ids.hdGone, C, env.seed.memberAId]
    );
    await client.query(
      `INSERT INTO app.privacy_request (id, company_id, request_type, subject_email_hash, due_at, status) VALUES
       ($1, $3, 'ACCESS', repeat('a', 64), clock_timestamp() + interval '30 days', 'RECEIVED'),
       ($2, $3, 'ACCESS', repeat('b', 64), clock_timestamp() + interval '30 days', 'RECEIVED')`,
      [ids.prLive, ids.prGone, C]
    );
    await client.query(
      `INSERT INTO app.portal_invite (id, company_id, party_id, token_hash, expires_at) VALUES
       ($1, $3, $4, $5, clock_timestamp() + interval '7 days'), ($2, $3, $4, $6, clock_timestamp() + interval '7 days')`,
      [ids.ivLive, ids.ivGone, C, P, crypto.randomBytes(32), crypto.randomBytes(32)]
    );

    await cancel('crm_opportunity', [ids.oppGone]);
    await cancel('sales_order', [ids.soGone]);
    await cancel('sales_return', [ids.srGone]);
    await cancel('sales_return_line', [ids.srlGoneLine]);
    await cancel('sales_target', [ids.tgGone]);
    await cancel('shipment', [ids.shGone]);
    await cancel('rental_contract', [ids.rcGone]);
    await cancel('rental_asset', [ids.raGone]);
    await cancel('system_notice', [ids.ntGone]);
    await cancel('helpdesk_ticket', [ids.hdGone]);
    await cancel('privacy_request', [ids.prGone]);
    await cancel('portal_invite', [ids.ivGone]);
  }, 120_000);

  afterAll(async () => {
    await client?.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('영업 요약: 취소한 기회·수주·반품·반품 줄·목표를 빼고 합한다', async () => {
    const s = await getSalesSummary(pc, C, {} as never);
    expect(s.pipeline_krw).toBe('1000');
    expect(s.orders_krw).toBe('2000');
    expect(s.returns_krw).toBe('200');
    expect(s.net_sales_krw).toBe('1800');
    expect(s.counts).toEqual({ opportunities: 1, orders: 1, returns: 1 });
    expect(s.target.target_krw).toBe('10000');
    expect(s.target.achieved_krw).toBe('1000');
    expect(s.target.achievement_rate_percent).toBe(10);
  });

  it('포털 주문 목록·건수와 포털 요약은 취소한 주문·출하를 빼고 센다', async () => {
    const session = { companyId: C, partyId: env.seed.partyId } as PortalSessionContext;
    const list = await listPortalOrders(pc, session, {});
    expect(list.rows.map((r) => r.id)).toEqual([ids.soLive]);
    expect(list.total).toBe(1);
    const sum = await getPortalSummary(pc, session);
    expect(sum.in_progress_orders).toBe(1);
    expect(sum.shipments_this_month).toBe(1);
  });

  it('렌탈 자산 현황은 취소한 자산·계약을 빼고 센다', async () => {
    const ov = await getAssetsOverview(pc, C);
    expect(ov.assets).toEqual({ total: 1, available: 1, rented: 0 });
    expect(ov.contracts).toEqual({ total: 1, active: 1, draft: 0 });
    expect(ov.monthlyRevenueKrw).toBe(300);
  });

  it('공지·헬프데스크·개인정보 요청·포털 초대 목록은 취소한 행을 보여 주지 않는다', async () => {
    expect((await listActiveSystemNotices(client, C)).map((r) => r.id)).toEqual([ids.ntLive]);
    expect((await listSupportTickets(client, C)).map((r) => r.id)).toEqual([ids.hdLive]);
    expect((await listSupportTickets(client, C, 'OPEN')).map((r) => r.id)).toEqual([ids.hdLive]);
    expect((await listPrivacyRequests(client, C)).map((r) => r.id)).toEqual([ids.prLive]);
    expect((await listPrivacyRequests(client, C, 'RECEIVED')).map((r) => r.id)).toEqual([ids.prLive]);
    expect((await listCompanyInvites(pc, C)).map((r) => r.id)).toEqual([ids.ivLive]);
    expect((await listCompanyInvites(pc, C, env.seed.partyId)).map((r) => r.id)).toEqual([ids.ivLive]);
  });
});
