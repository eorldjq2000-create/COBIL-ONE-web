import { describe, it, beforeAll, afterAll } from 'vitest';
import {
  initR3Db,
  cleanupR3Db,
  registerLane,
  R3Env,
} from './fixtures/pgr3_3_seed';
import { runDocFlow, expectReadOnlyPost } from './fixtures/pgr3_3_flow';

describe('PGR3-3 12절 외주: 외주 발주 흐름', () => {
  let env: R3Env;
  beforeAll(async () => {
    registerLane();
    env = await initR3Db(['subcontract_order']);
  });
  afterAll(() => cleanupR3Db(env));

  it('subcontract-orders: 생성→목록→단건→수정→전이(DRAFT→ISSUED)→금지전이→타사 404→취소', async () => {
    await runDocFlow(env, {
      resource: 'subcontract-orders',
      table: 'subcontract_order',
      docPrefix: 'SCO',
      initial: 'DRAFT',
      createBody: {
        subcontractor_id: env.seed.partyId,
        order_date: '2026-11-07',
      },
      patchBody: { order_date: '2026-11-09' },
      step: ['DRAFT', 'ISSUED'],
      badStep: ['DRAFT', 'SETTLED'],
    });
  });

  it('subcontract-order-lines 는 readOnly(부모 ISSUED 확정): POST 405, 쓰기 0건', async () => {
    await expectReadOnlyPost(
      env,
      'subcontract-order-lines',
      'subcontract_order_line',
      {
        subcontract_order_id: env.seed.partyId,
        item_id: env.seed.itemId,
        quantity: '1',
      }
    );
  });
});
