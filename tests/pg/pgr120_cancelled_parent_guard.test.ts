import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, type PoolClient } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, initTestDb, type TestEnv } from './fixtures/pgr3_0_fixture';
import { billRentalContract, depositRentalContract } from '../../src/server/groupware/w4/rentalBilling';
import { getComplianceReport } from '../../src/server/operations/w4/compliance';

// PGR120: 범용 취소로 취소한 렌탈 계약에 청구·보증금을 걸 수 없고, 컴플라이언스 개인정보 요청 집계는 취소 행을 빼고 센다.
describe('PGR120 취소된 계약·요청은 청구·집계에서 빠진다', () => {
  let env: TestEnv;
  let client: Client;
  let pc: PoolClient;
  let C: string;
  let M: string;
  const id = () => crypto.randomUUID();
  const ids = { raLive: id(), raGone: id(), rcLive: id(), rcGone: id(), prLive: id(), prGone: id() };
  const cancel = (table: string, rowIds: string[]) =>
    client.query(
      `UPDATE app.${table} SET cancelled_at = clock_timestamp(), cancelled_by = $1, cancel_reason = 'PGR120 시험 취소' WHERE id = ANY($2::uuid[])`,
      [M, rowIds]
    );

  beforeAll(async () => {
    env = await initTestDb('pgr120_cancel');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    pc = client as unknown as PoolClient;
    C = env.seed.companyAId;
    M = env.seed.memberAId;
    const P = env.seed.partyId;
    await client.query(
      `INSERT INTO app.rental_asset (id, company_id, asset_no, item_id, status) VALUES
       ($1, $3, 'RA-120-LIVE', $4, 'RENTED'), ($2, $3, 'RA-120-GONE', $4, 'RENTED')`,
      [ids.raLive, ids.raGone, C, env.seed.itemId]
    );
    await client.query(
      `INSERT INTO app.rental_contract (id, company_id, contract_no, party_id, rental_asset_id, starts_on, billing_cycle, periodic_amount_krw, status) VALUES
       ($1, $3, 'RC-120-LIVE', $4, $5, DATE '2026-01-01', 'MONTHLY', 300, 'ACTIVE'),
       ($2, $3, 'RC-120-GONE', $4, $6, DATE '2026-01-01', 'MONTHLY', 900, 'ACTIVE')`,
      [ids.rcLive, ids.rcGone, C, P, ids.raLive, ids.raGone]
    );
    await client.query(
      `INSERT INTO app.privacy_request (id, company_id, request_type, subject_email_hash, due_at, status) VALUES
       ($1, $3, 'ACCESS', repeat('c', 64), clock_timestamp() + interval '30 days', 'RECEIVED'),
       ($2, $3, 'ACCESS', repeat('d', 64), clock_timestamp() + interval '30 days', 'RECEIVED')`,
      [ids.prLive, ids.prGone, C]
    );
    await cancel('rental_contract', [ids.rcGone]);
    await cancel('privacy_request', [ids.prGone]);
  }, 120_000);

  afterAll(async () => {
    await client?.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('취소한 활성 계약에는 청구 일정을 만들지 않고 404, 살아 있는 계약은 그대로 만든다', async () => {
    await expect(
      billRentalContract(pc, C, M, ids.rcGone, { billing_date: '2026-02-01', idempotency_key: 'pgr120-gone' })
    ).rejects.toThrow('렌탈 계약을 찾을 수 없습니다');
    const gone = await client.query('SELECT count(*)::int AS n FROM app.rental_billing_schedule WHERE rental_contract_id = $1', [ids.rcGone]);
    expect(gone.rows[0].n).toBe(0);
    const ok = await billRentalContract(pc, C, M, ids.rcLive, { billing_date: '2026-02-01', idempotency_key: 'pgr120-live' });
    expect(ok.schedule.status).toBe('GENERATED');
    expect(ok.schedule.amount_krw).toBe('300');
  });

  it('취소한 계약의 보증금 처리는 404, 살아 있는 계약은 원장 연동 전 503', async () => {
    const input = { event_type: 'RECEIPT' as const, amount_krw: 1000, event_date: '2026-02-01' };
    await expect(depositRentalContract(pc, C, M, ids.rcGone, input)).rejects.toThrow('렌탈 계약을 찾을 수 없습니다');
    await expect(depositRentalContract(pc, C, M, ids.rcLive, input)).rejects.toThrow('보증금 전표 원장 연동(F/B)이 필요합니다');
  });

  it('컴플라이언스 개인정보 요청 집계는 취소한 요청을 빼고 센다', async () => {
    const r = await getComplianceReport(client, C);
    expect(r.privacy_requests).toEqual({ total: 1, received: 1, in_progress: 0, completed: 0, overdue: 0 });
  });
});
