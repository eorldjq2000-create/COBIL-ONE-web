import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';

describe('PGR2C Item 6: 출고 배분 LOT 검증 및 게시 후 배분 변경 차단', () => {
  const testDbName = `cobil_pgtest_alloc_${crypto.randomBytes(4).toString('hex')}`;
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

    lotAId = crypto.randomUUID();
    lotBId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.inventory_lot (id, company_id, item_id, lot_no, status) VALUES
       ($1, $2, $3, 'LOT-A-PGR2C', 'AVAILABLE'),
       ($4, $2, $3, 'LOT-B-PGR2C', 'AVAILABLE')`,
      [lotAId, seed.companyAId, seed.itemId, lotBId]
    );

    // LOT A 10개 입고
    await adminClient.query(
      `INSERT INTO app.stock_movement (
        id, company_id, branch_id, movement_no, item_id,
        to_location_id, lot_id, quantity, unit_price, amount_krw,
        movement_date, movement_type, source_type, source_id, status, idempotency_key
      ) VALUES ($1, $2, $3, 'MOV-IN-LOTA', $4, $5, $6, 10, 1000, 10000, CURRENT_DATE, 'RECEIPT', 'PURCHASE', $7, 'POSTED', 'idem-alloc-seed-1')`,
      [crypto.randomUUID(), seed.companyAId, seed.branchAId, seed.itemId, seed.locationId, lotAId, crypto.randomUUID()]
    );
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('배분 합(2) != 출고 수량(3) -> 게시 거부', async () => {
    const moveId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.stock_movement (
        id, company_id, branch_id, movement_no, item_id,
        from_location_id, quantity, unit_price, amount_krw,
        movement_date, movement_type, source_type, source_id, status, idempotency_key
      ) VALUES ($1, $2, $3, 'MOV-ALLOC-DIFF', $4, $5, 3, 1000, 3000, CURRENT_DATE, 'ISSUE', 'SHIPMENT', $6, 'PENDING', 'idem-alloc-diff')`,
      [moveId, seed.companyAId, seed.branchAId, seed.itemId, seed.locationId, crypto.randomUUID()]
    );

    await adminClient.query(
      `INSERT INTO app.stock_movement_allocation (id, company_id, stock_movement_id, lot_id, quantity)
       VALUES ($1, $2, $3, $4, 2)`,
      [crypto.randomUUID(), seed.companyAId, moveId, lotAId]
    );

    await expect(
      adminClient.query(`UPDATE app.stock_movement SET status = 'POSTED' WHERE id = $1`, [moveId])
    ).rejects.toThrow(/일치하지 않습니다/);
  });

  it('LOT A 10, LOT B 0 에서 배분(A 2, B 1) 출고 3 -> 거부 + 잔액 변화 0', async () => {
    const moveId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.stock_movement (
        id, company_id, branch_id, movement_no, item_id,
        from_location_id, quantity, unit_price, amount_krw,
        movement_date, movement_type, source_type, source_id, status, idempotency_key
      ) VALUES ($1, $2, $3, 'MOV-ALLOC-FAIL', $4, $5, 3, 1000, 3000, CURRENT_DATE, 'ISSUE', 'SHIPMENT', $6, 'PENDING', 'idem-alloc-fail')`,
      [moveId, seed.companyAId, seed.branchAId, seed.itemId, seed.locationId, crypto.randomUUID()]
    );

    await adminClient.query(
      `INSERT INTO app.stock_movement_allocation (id, company_id, stock_movement_id, lot_id, quantity)
       VALUES ($1, $2, $3, $4, 2), ($5, $2, $3, $6, 1)`,
      [crypto.randomUUID(), seed.companyAId, moveId, lotAId, crypto.randomUUID(), lotBId]
    );

    await expect(
      adminClient.query(`UPDATE app.stock_movement SET status = 'POSTED' WHERE id = $1`, [moveId])
    ).rejects.toThrow(/음수 재고/);

    const balA = await adminClient.query(
      `SELECT on_hand FROM app.stock_balance WHERE company_id = $1 AND item_id = $2 AND lot_id = $3`,
      [seed.companyAId, seed.itemId, lotAId]
    );
    expect(Number(balA.rows[0].on_hand)).toBe(10);
  });

  it('배분(A 3) 출고 3 성공 -> A 잔액 7', async () => {
    const moveId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.stock_movement (
        id, company_id, branch_id, movement_no, item_id,
        from_location_id, quantity, unit_price, amount_krw,
        movement_date, movement_type, source_type, source_id, status, idempotency_key
      ) VALUES ($1, $2, $3, 'MOV-ALLOC-SUCC', $4, $5, 3, 1000, 3000, CURRENT_DATE, 'ISSUE', 'SHIPMENT', $6, 'PENDING', 'idem-alloc-succ')`,
      [moveId, seed.companyAId, seed.branchAId, seed.itemId, seed.locationId, crypto.randomUUID()]
    );

    await adminClient.query(
      `INSERT INTO app.stock_movement_allocation (id, company_id, stock_movement_id, lot_id, quantity)
       VALUES ($1, $2, $3, $4, 3)`,
      [crypto.randomUUID(), seed.companyAId, moveId, lotAId]
    );

    await adminClient.query(`UPDATE app.stock_movement SET status = 'POSTED' WHERE id = $1`, [moveId]);

    const balA = await adminClient.query(
      `SELECT on_hand FROM app.stock_balance WHERE company_id = $1 AND item_id = $2 AND lot_id = $3`,
      [seed.companyAId, seed.itemId, lotAId]
    );
    expect(Number(balA.rows[0].on_hand)).toBe(7);

    // POSTED 수불에 배분 INSERT 시도 -> 거부
    await expect(
      adminClient.query(
        `INSERT INTO app.stock_movement_allocation (id, company_id, stock_movement_id, lot_id, quantity)
         VALUES ($1, $2, $3, $4, 1)`,
        [crypto.randomUUID(), seed.companyAId, moveId, lotAId]
      )
    ).rejects.toThrow(/확정\(POSTED\)된 수불의 배분/);
  });

  it('HOLD 5 걸린 A (현재고 7, 가용 2)에 배분 A 3 출고 시도 -> 거부', async () => {
    await adminClient.query(
      `UPDATE app.stock_balance SET hold = 5 WHERE company_id = $1 AND item_id = $2 AND lot_id = $3`,
      [seed.companyAId, seed.itemId, lotAId]
    );

    const moveId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.stock_movement (
        id, company_id, branch_id, movement_no, item_id,
        from_location_id, quantity, unit_price, amount_krw,
        movement_date, movement_type, source_type, source_id, status, idempotency_key
      ) VALUES ($1, $2, $3, 'MOV-ALLOC-HOLD', $4, $5, 3, 1000, 3000, CURRENT_DATE, 'ISSUE', 'SHIPMENT', $6, 'PENDING', 'idem-alloc-hold')`,
      [moveId, seed.companyAId, seed.branchAId, seed.itemId, seed.locationId, crypto.randomUUID()]
    );

    await adminClient.query(
      `INSERT INTO app.stock_movement_allocation (id, company_id, stock_movement_id, lot_id, quantity)
       VALUES ($1, $2, $3, $4, 3)`,
      [crypto.randomUUID(), seed.companyAId, moveId, lotAId]
    );

    await expect(
      adminClient.query(`UPDATE app.stock_movement SET status = 'POSTED' WHERE id = $1`, [moveId])
    ).rejects.toThrow(/가용량 부족|음수 재고/);

    // HOLD 해제
    await adminClient.query(
      `UPDATE app.stock_balance SET hold = 0 WHERE company_id = $1 AND item_id = $2 AND lot_id = $3`,
      [seed.companyAId, seed.itemId, lotAId]
    );
  });

  it('allocation 없는 기존 수불 출고는 기존 로직으로 정상 동작', async () => {
    await adminClient.query(
      `INSERT INTO app.stock_movement (
        id, company_id, branch_id, movement_no, item_id,
        from_location_id, lot_id, quantity, unit_price, amount_krw,
        movement_date, movement_type, source_type, source_id, status, idempotency_key
      ) VALUES ($1, $2, $3, 'MOV-NO-ALLOC', $4, $5, $6, 1, 1000, 1000, CURRENT_DATE, 'ISSUE', 'SHIPMENT', $7, 'POSTED', 'idem-no-alloc')`,
      [crypto.randomUUID(), seed.companyAId, seed.branchAId, seed.itemId, seed.locationId, lotAId, crypto.randomUUID()]
    );

    const balA = await adminClient.query(
      `SELECT on_hand FROM app.stock_balance WHERE company_id = $1 AND item_id = $2 AND lot_id = $3`,
      [seed.companyAId, seed.itemId, lotAId]
    );
    expect(Number(balA.rows[0].on_hand)).toBe(6);
  });
});
