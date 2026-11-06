import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  initR3Db,
  cleanupR3Db,
  registerLane,
  R3Env,
} from './fixtures/pgr3_3_seed';
import { runDocFlow, expectReadOnlyPost } from './fixtures/pgr3_3_flow';

describe('PGR3-3 7절 재고: 실사 문서 흐름', () => {
  let env: R3Env;
  beforeAll(async () => {
    registerLane();
    env = await initR3Db(['inventory_count']);
  });
  afterAll(() => cleanupR3Db(env));

  it('inventory-counts: 생성→목록→단건→수정→전이→금지전이→타사 404→취소', async () => {
    await runDocFlow(env, {
      resource: 'inventory-counts',
      table: 'inventory_count',
      docPrefix: 'CNT',
      initial: 'DRAFT',
      createBody: {
        warehouse_id: env.seed.warehouseId,
        count_date: '2026-11-07',
      },
      patchBody: { count_date: '2026-11-08' },
      step: ['DRAFT', 'COUNTING'],
      badStep: ['DRAFT', 'POSTED'],
    });
  });

  it('stock-movements 는 readOnly: POST 405, 쓰기 0건', async () => {
    await expectReadOnlyPost(env, 'stock-movements', 'stock_movement', {
      movement_no: 'M-1',
      item_id: env.seed.itemId,
      quantity: '1',
      movement_date: '2026-11-07',
      movement_type: 'IN',
      source_type: 'MANUAL',
      source_id: env.seed.itemId,
      idempotency_key: 'k-1',
    });
  });
});
