import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';

describe('Item 6: LOT·시리얼 잔액 분리 및 HOLD 가용량 검증', () => {
  const testDbName = `cobil_pgtest_lot_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let adminClient: Client;
  let lotAId: string;
  let lotBId: string;

  beforeAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    await migrate({ database: testDbName, pgConfig: adminConfig });

    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();
    seed = await seedTestData(adminClient);

    // 1. LOT A, LOT B 등록
    lotAId = crypto.randomUUID();
    lotBId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.inventory_lot (id, company_id, item_id, lot_no, status) VALUES
       ($1, $2, $3, 'LOT-A-001', 'AVAILABLE'),
       ($4, $2, $3, 'LOT-B-001', 'AVAILABLE')`,
      [lotAId, seed.companyAId, seed.itemId, lotBId]
    );

    // 2. LOT A 10개 입고
    await adminClient.query(
      `INSERT INTO app.stock_movement (
        id, company_id, branch_id, movement_no, item_id,
        to_location_id, lot_id, quantity, unit_price, amount_krw,
        movement_date, movement_type, source_type, source_id, status, idempotency_key
      ) VALUES ($1, $2, $3, 'MOV-IN-LOTA', $4, $5, $6, 10, 1000, 10000, CURRENT_DATE, 'RECEIPT', 'PURCHASE', $7, 'POSTED', 'idem-lot-in-1')`,
      [
        crypto.randomUUID(),
        seed.companyAId,
        seed.branchAId,
        seed.itemId,
        seed.locationId,
        lotAId,
        crypto.randomUUID(),
      ]
    );
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('LOT A 10, LOT B 0 상태에서 LOT B 지정 출고 1 거부', async () => {
    await expect(
      adminClient.query(
        `INSERT INTO app.stock_movement (
          id, company_id, branch_id, movement_no, item_id,
          from_location_id, lot_id, quantity, unit_price, amount_krw,
          movement_date, movement_type, source_type, source_id, status, idempotency_key
        ) VALUES ($1, $2, $3, 'MOV-OUT-LOTB-FAIL', $4, $5, $6, 1, 1000, 1000, CURRENT_DATE, 'ISSUE', 'SHIPMENT', $7, 'POSTED', 'idem-lot-b-fail')`,
        [
          crypto.randomUUID(),
          seed.companyAId,
          seed.branchAId,
          seed.itemId,
          seed.locationId,
          lotBId,
          crypto.randomUUID(),
        ]
      )
    ).rejects.toThrow(/음수 재고/);
  });

  it('LOT A 지정 출고 3 정상 반영 -> LOT A 잔액 7', async () => {
    await adminClient.query(
      `INSERT INTO app.stock_movement (
        id, company_id, branch_id, movement_no, item_id,
        from_location_id, lot_id, quantity, unit_price, amount_krw,
        movement_date, movement_type, source_type, source_id, status, idempotency_key
      ) VALUES ($1, $2, $3, 'MOV-OUT-LOTA-3', $4, $5, $6, 3, 1000, 3000, CURRENT_DATE, 'ISSUE', 'SHIPMENT', $7, 'POSTED', 'idem-lot-a-out-3')`,
      [
        crypto.randomUUID(),
        seed.companyAId,
        seed.branchAId,
        seed.itemId,
        seed.locationId,
        lotAId,
        crypto.randomUUID(),
      ]
    );

    const balRes = await adminClient.query(
      `SELECT on_hand FROM app.stock_balance WHERE company_id = $1 AND item_id = $2 AND lot_id = $3`,
      [seed.companyAId, seed.itemId, lotAId]
    );
    expect(Number(balRes.rows[0].on_hand)).toBe(7);
  });

  it('HOLD 5 걸린 LOT A 에서 출고 3 거부 (가용량 2 < 요청 3)', async () => {
    // LOT A에 hold = 5 설정
    await adminClient.query(
      `UPDATE app.stock_balance SET hold = 5 WHERE company_id = $1 AND item_id = $2 AND lot_id = $3`,
      [seed.companyAId, seed.itemId, lotAId]
    );

    await expect(
      adminClient.query(
        `INSERT INTO app.stock_movement (
          id, company_id, branch_id, movement_no, item_id,
          from_location_id, lot_id, quantity, unit_price, amount_krw,
          movement_date, movement_type, source_type, source_id, status, idempotency_key
        ) VALUES ($1, $2, $3, 'MOV-OUT-LOTA-HOLD', $4, $5, $6, 3, 1000, 3000, CURRENT_DATE, 'ISSUE', 'SHIPMENT', $7, 'POSTED', 'idem-lot-a-hold')`,
        [
          crypto.randomUUID(),
          seed.companyAId,
          seed.branchAId,
          seed.itemId,
          seed.locationId,
          lotAId,
          crypto.randomUUID(),
        ]
      )
    ).rejects.toThrow(/음수 재고/);
  });
});
