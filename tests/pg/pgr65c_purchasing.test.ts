import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import type { Client } from 'pg';
import { initPurchasingDb, withAdmin, type PurchasingTestEnv } from './fixtures/w4_p_db';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { callSubmitOrder, callFromShortage } from './fixtures/w4_p_api';
import { setW4, insertActivation, runBackfill } from './fixtures/pgr65c_env';
import { completeApproval } from '@/server/engines/approval/completion';
import { processApprovedOrder } from '@/server/purchasing/approval';

describe('PGR65C-MODLINK: purchasing (tests/pg/pgr65c_purchasing.test.ts)', () => {
  let env: PurchasingTestEnv;
  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });

  beforeAll(async () => {
    process.env.CRON_SECRET = crypto.randomUUID();
    env = await initPurchasingDb('w4_p_pgr65c');
  });

  afterAll(async () => {
    await withAdmin(env, async (c) => {
      await setW4(c, env.seed.companyAId, ['A', 'N', 'P', 'S', 'U'], true);
    });
    await cleanupTestDb(env?.testDbName);
  });

  async function createAndApprovePO(c: Client, supplierId = env.supplierAId) {
    const poId = crypto.randomUUID();
    const docNo = 'PO-' + poId.slice(0, 8);
    await c.query(
      `INSERT INTO app.purchase_order (
        id, company_id, document_no, supplier_id, order_date, status, row_version, supply_amount_krw, tax_amount_krw, total_amount_krw
      ) VALUES ($1, $2, $3, $4, '2026-11-09', 'DRAFT', 1, 100000, 10000, 110000)`,
      [poId, env.seed.companyAId, docNo, supplierId]
    );
    await c.query(
      `INSERT INTO app.purchase_order_line (
        id, company_id, purchase_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw
      ) VALUES ($1, $2, $3, 1, $4, 10, 10000, 100000, 10000)`,
      [crypto.randomUUID(), env.seed.companyAId, poId, env.seed.itemId]
    );
    const submitRes = await callSubmitOrder(poId, { ...a(), body: { row_version: 1 } });
    const instanceId = submitRes.json.approval_instance_id;
    await c.query("UPDATE app.approval_instance SET status='APPROVED' WHERE id=$1", [instanceId]);
    return { poId, instanceId };
  }

  it('T3-3a & T3-3b: A disabled skips L3; A enabled issues PO', async () => {
    await withAdmin(env, async (c) => {
      const { poId, instanceId } = await createAndApprovePO(c);
      await setW4(c, env.seed.companyAId, ['A'], false);

      const docType = (await c.query('SELECT document_type FROM app.approval_instance WHERE id=$1', [instanceId])).rows[0].document_type;
      const ctx = { client: c, companyId: env.seed.companyAId, memberId: env.seed.memberAId, idempotencyKey: crypto.randomUUID() } as any;
      const instance = { id: instanceId, document_id: poId, document_type: docType, requester_id: env.seed.memberAId, status: 'APPROVED' } as any;
      const source = { id: poId, document_type: docType, branch_id: null, version: 1 } as any;

      const resA = await completeApproval(ctx, instance, source, crypto.randomUUID());
      expect(resA).toEqual({ skippedLinks: ['L3'] });
      const poA = (await c.query('SELECT status FROM app.purchase_order WHERE id=$1', [poId])).rows[0];
      expect(poA.status).toBe('DRAFT');

      await setW4(c, env.seed.companyAId, ['A'], true);
      const resB = await completeApproval(ctx, instance, source, crypto.randomUUID());
      expect(resB.status).toBe('ISSUED');
      const poB = (await c.query('SELECT status FROM app.purchase_order WHERE id=$1', [poId])).rows[0];
      expect(poB.status).toBe('ISSUED');
    });
  });

  it('T3-4a & T3-4b: N disabled blocks from-shortage with 409 LINK_DISABLED; N enabled succeeds', async () => {
    const q1 = crypto.randomUUID(); const q2 = crypto.randomUUID();
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.purchase_recommendation_queue (id, company_id, item_id, recommended_quantity, requirement_date, status)
         VALUES ($1, $2, $3, 10, '2026-11-10', 'PENDING'), ($4, $2, $3, 20, '2026-11-11', 'PENDING')`,
        [q1, env.seed.companyAId, env.seed.itemId, q2]
      );
      await setW4(c, env.seed.companyAId, ['N'], false);
    });

    const prBefore = await withAdmin(env, async (c) => (await c.query('SELECT count(*)::int AS count FROM app.purchase_requisition')).rows[0].count);
    const resA = await callFromShortage({ ...a(), body: { recommendation_ids: [q1, q2] } });
    expect(resA.status).toBe(409);
    expect(resA.json.error.code).toBe('LINK_DISABLED');

    await withAdmin(env, async (c) => {
      const prAfter = (await c.query('SELECT count(*)::int AS count FROM app.purchase_requisition')).rows[0].count;
      expect(prAfter).toBe(prBefore);
      const statuses = (await c.query('SELECT status FROM app.purchase_recommendation_queue WHERE id=ANY($1::uuid[])', [[q1, q2]])).rows;
      expect(statuses.every(s => s.status === 'PENDING')).toBe(true);
      await setW4(c, env.seed.companyAId, ['N'], true);
    });

    const resB = await callFromShortage({ ...a(), body: { recommendation_ids: [q1, q2] } });
    expect(resB.status).toBe(201);
  });

  it('T4-4: L3 backfill issues DRAFT POs and is idempotent', async () => {
    let po1Id = ''; let po2Id = ''; let v2Before = 0;
    await withAdmin(env, async (c) => {
      const po1 = await createAndApprovePO(c);
      po1Id = po1.poId;
      const po2 = await createAndApprovePO(c);
      po2Id = po2.poId;
      await processApprovedOrder(c, env.seed.companyAId, env.seed.memberAId, po2.poId, po2.instanceId);
      v2Before = (await c.query('SELECT row_version FROM app.purchase_order WHERE id=$1', [po2Id])).rows[0].row_version;
    });

    const eventId = await withAdmin(env, async (c) => insertActivation(c, env.seed.companyAId, env.seed.memberAId, ['L3']));
    const res = await runBackfill();
    expect(res.status).toBe(200);

    await withAdmin(env, async (c) => {
      const po1Row = (await c.query('SELECT status FROM app.purchase_order WHERE id=$1', [po1Id])).rows[0];
      expect(po1Row.status).toBe('ISSUED');
      const po2Row = (await c.query('SELECT status, row_version FROM app.purchase_order WHERE id=$1', [po2Id])).rows[0];
      expect(po2Row.status).toBe('ISSUED');
      expect(po2Row.row_version).toBe(v2Before);
      const ev = (await c.query('SELECT status FROM app.outbox_event WHERE id=$1', [eventId])).rows[0];
      expect(ev.status).toBe('DELIVERED');
    });
  });

  it('T4-5 & T4-5b: L3 backfill retries on inactive supplier up to 3 times then marks DEAD', async () => {
    let po3Id = '';
    await withAdmin(env, async (c) => {
      const po3 = await createAndApprovePO(c);
      po3Id = po3.poId;
      await c.query("UPDATE app.party SET status='INACTIVE' WHERE id=$1", [env.supplierAId]);
    });

    const eventId = await withAdmin(env, async (c) => insertActivation(c, env.seed.companyAId, env.seed.memberAId, ['L3']));
    const res1 = await runBackfill();
    expect(res1.status).toBe(200);

    await withAdmin(env, async (c) => {
      const ev1 = (await c.query('SELECT status, attempt_count, last_error FROM app.outbox_event WHERE id=$1', [eventId])).rows[0];
      expect(ev1.status).toBe('RETRY');
      expect(ev1.attempt_count).toBe(1);
      expect(ev1.last_error).toBe('INACTIVE_SUPPLIER');
      const poRow1 = (await c.query('SELECT status FROM app.purchase_order WHERE id=$1', [po3Id])).rows[0];
      expect(poRow1.status).toBe('DRAFT');

      await c.query("UPDATE app.outbox_event SET available_at = clock_timestamp() - interval '1 second' WHERE id=$1", [eventId]);
    });

    await runBackfill();
    await withAdmin(env, async (c) => {
      const ev2 = (await c.query('SELECT status, attempt_count FROM app.outbox_event WHERE id=$1', [eventId])).rows[0];
      expect(ev2.status).toBe('RETRY');
      expect(ev2.attempt_count).toBe(2);
      await c.query("UPDATE app.outbox_event SET available_at = clock_timestamp() - interval '1 second' WHERE id=$1", [eventId]);
    });

    await runBackfill();
    await withAdmin(env, async (c) => {
      const ev3 = (await c.query('SELECT status, attempt_count FROM app.outbox_event WHERE id=$1', [eventId])).rows[0];
      expect(ev3.status).toBe('DEAD');
      expect(ev3.attempt_count).toBe(3);
      const poRow3 = (await c.query('SELECT status FROM app.purchase_order WHERE id=$1', [po3Id])).rows[0];
      expect(poRow3.status).toBe('DRAFT');
      await c.query("UPDATE app.party SET status='ACTIVE' WHERE id=$1", [env.supplierAId]);
    });
  });
});
