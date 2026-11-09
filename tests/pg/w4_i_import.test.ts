import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { setupInventoryTestDb, teardownInventoryTestDb, InventoryTestFixture } from './fixtures/w4_i_db';
import { stockMovementTarget } from '@/server/import/targets/stock-movement';

describe('W4 I-S Import Target: stock-movement (HTTP + PG)', () => {
  let fix: InventoryTestFixture;

  beforeAll(async () => {
    fix = await setupInventoryTestDb('w4_i_imp');
  });

  afterAll(async () => {
    await teardownInventoryTestDb(fix);
  });

  it('validateRow: 유효한 수불 행은 오류 없이 정규화되어야 한다', async () => {
    const row = {
      sku: 'SKU-PLAIN-01',
      location_code: 'LOC-MAIN',
      quantity: '25',
      movement_type: 'RECEIPT',
    };

    const errors = await stockMovementTarget.validateRow(fix.client, fix.env.seed.companyAId, row);
    expect(errors).toEqual([]);
    expect(row.quantity).toBe(25);
    expect((row as any).item_id).toBe(fix.itemPlainId);
    expect((row as any).to_location_id).toBe(fix.locMainId);
  });

  it('validateRow: 수량 오류, 없는 품목, 없는 위치, LOT 필수 누락 시 적절한 오류 코드를 반환해야 한다', async () => {
    const badQtyRow = { sku: 'SKU-PLAIN-01', location_code: 'LOC-MAIN', quantity: '-10' };
    const badQtyErrors = await stockMovementTarget.validateRow(fix.client, fix.env.seed.companyAId, badQtyRow);
    expect(badQtyErrors).toContain('INVALID_QUANTITY');

    const unknownSkuRow = { sku: 'NON-EXISTENT-SKU', location_code: 'LOC-MAIN', quantity: '10' };
    const skuErrors = await stockMovementTarget.validateRow(fix.client, fix.env.seed.companyAId, unknownSkuRow);
    expect(skuErrors).toContain('ITEM_NOT_FOUND');

    const unknownLocRow = { sku: 'SKU-PLAIN-01', location_code: 'LOC-GHOST', quantity: '10' };
    const locErrors = await stockMovementTarget.validateRow(fix.client, fix.env.seed.companyAId, unknownLocRow);
    expect(locErrors).toContain('LOCATION_NOT_FOUND');

    const lotMissingRow = { sku: 'SKU-LOT-01', location_code: 'LOC-MAIN', quantity: '10' };
    const lotErrors = await stockMovementTarget.validateRow(fix.client, fix.env.seed.companyAId, lotMissingRow);
    expect(lotErrors).toContain('LOT_REQUIRED');
  });

  it('insert & cancel: 가져오기 실행 시 수불이 정상 반영되고 취소 시 역수불이 기록되어야 한다', async () => {
    // 트랜잭션 컨텍스트 활성화
    await fix.client.query('BEGIN');
    await fix.client.query(`SELECT app.begin_request($1, $2, null)`, [
      fix.env.seed.userAId,
      fix.env.seed.companyAId,
    ]);

    const normalizedRow: any = {
      item_id: fix.itemPlainId,
      to_location_id: fix.locMainId,
      quantity: 15,
      unit_price: 1200,
      movement_type: 'RECEIPT',
      idempotency_key: `IMP-${Date.now()}`,
    };

    const moveId = await stockMovementTarget.insert(
      fix.client,
      fix.env.seed.companyAId,
      fix.env.seed.memberAId,
      normalizedRow
    );

    expect(moveId).toBeDefined();

    // 수불 상태 확인
    const moveRes = await fix.client.query(
      `SELECT status, quantity FROM app.stock_movement WHERE id = $1`,
      [moveId]
    );
    expect(moveRes.rows[0].status).toBe('POSTED');
    expect(Number(moveRes.rows[0].quantity)).toBe(15);

    // cancel 호출하여 역수불 확인
    await stockMovementTarget.cancel(
      fix.client,
      fix.env.seed.companyAId,
      fix.env.seed.memberAId,
      moveId,
      '가져오기 오류 취소'
    );

    const cancelRes = await fix.client.query(
      `SELECT status, movement_type, correction_of_id, quantity FROM app.stock_movement WHERE correction_of_id = $1`,
      [moveId]
    );
    expect(cancelRes.rows.length).toBe(1);
    expect(cancelRes.rows[0].movement_type).toBe('ADJUSTMENT');
    expect(Number(cancelRes.rows[0].quantity)).toBe(15);

    await fix.client.query('COMMIT');
  });
});
