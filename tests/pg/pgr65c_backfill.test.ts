import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { openLogistics, closeLogistics, logisticsRequest, type LogisticsEnv } from './fixtures/w4_l_env';
import { seedShipment } from './fixtures/w4_l_seed';
import { setW4, insertActivation, runBackfill } from './fixtures/pgr65c_env';
import { POST as shipOrder } from '@/app/api/v2/shipments/route';
import { todayKst } from '@/server/time/kstDate';

describe('PGR65C-MODLINK: backfill (tests/pg/pgr65c_backfill.test.ts)', () => {
  let env: LogisticsEnv;
  let shipXId = '';
  let shipYId = '';

  beforeAll(async () => {
    process.env.CRON_SECRET = crypto.randomUUID();
    env = await openLogistics();
    await setW4(env.admin, env.seed.companyAId, ['F'], false);

    const seededX = await seedShipment(env);
    const resX = await shipOrder(logisticsRequest(env, '/api/v2/shipments', {
      ...seededX.legacyBody,
      tracking_no: crypto.randomUUID(),
    }));
    expect(resX.status).toBe(201);
    shipXId = (await resX.json()).shipment.id;

    const seededY = await seedShipment(env);
    const resY = await shipOrder(logisticsRequest(env, '/api/v2/shipments', {
      ...seededY.legacyBody,
      tracking_no: crypto.randomUUID(),
    }));
    expect(resY.status).toBe(201);
    shipYId = (await resY.json()).shipment.id;

    await env.admin.query("UPDATE app.shipment SET shipped_at='2026-01-15T10:00:00+09:00' WHERE id=$1", [shipXId]);
    await env.admin.query("UPDATE app.shipment SET shipped_at='2026-02-10T10:00:00+09:00' WHERE id=$1", [shipYId]);
    await env.admin.query(
      "INSERT INTO app.module_closing_lock (company_id, module_type, lock_year_month) VALUES ($1, 'ACCOUNTING', '2026-01-01')",
      [env.seed.companyAId]
    );
    await setW4(env.admin, env.seed.companyAId, ['F'], true);
  });

  afterAll(async () => {
    if (env) {
      await setW4(env.admin, env.seed.companyAId, ['F'], true);
      await closeLogistics(env);
    }
  });

  it('T4-1: L2 backfill creates retro journals; closed period uses todayKst with prefix', async () => {
    const eventId = await insertActivation(env.admin, env.seed.companyAId, env.seed.memberAId, ['L2']);
    const res = await runBackfill();
    expect(res.status).toBe(200);

    const jX = (await env.admin.query("SELECT *, posting_date::text AS posting_date_str FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=$1", [shipXId])).rows;
    const jY = (await env.admin.query("SELECT *, posting_date::text AS posting_date_str FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=$1", [shipYId])).rows;
    expect(jX.length).toBe(1);
    expect(jY.length).toBe(1);

    expect(jY[0].posting_date_str).toBe('2026-02-10');
    expect(jY[0].description.startsWith('[소급 생성]')).toBe(false);

    expect(jX[0].posting_date_str).toBe(todayKst());
    expect(jX[0].description.startsWith('[소급 생성] 매출전표')).toBe(true);

    const ev = (await env.admin.query('SELECT status, attempt_count FROM app.outbox_event WHERE id=$1', [eventId])).rows[0];
    expect(ev.status).toBe('DELIVERED');
    expect(ev.attempt_count).toBe(0);
  });

  it('T4-2: re-running L2 backfill is idempotent', async () => {
    const totalBefore = (await env.admin.query('SELECT count(*)::int AS count FROM app.journal_entry')).rows[0].count;
    const eventId = await insertActivation(env.admin, env.seed.companyAId, env.seed.memberAId, ['L2']);
    const res = await runBackfill();
    expect(res.status).toBe(200);

    const jX = (await env.admin.query("SELECT count(*)::int AS c FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=$1", [shipXId])).rows[0].c;
    const jY = (await env.admin.query("SELECT count(*)::int AS c FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=$1", [shipYId])).rows[0].c;
    expect(jX).toBe(1);
    expect(jY).toBe(1);
    const totalAfter = (await env.admin.query('SELECT count(*)::int AS count FROM app.journal_entry')).rows[0].count;
    expect(totalAfter).toBe(totalBefore);

    const ev = (await env.admin.query('SELECT status FROM app.outbox_event WHERE id=$1', [eventId])).rows[0];
    expect(ev.status).toBe('DELIVERED');
  });

  it('T4-3: L1, L4 events are no-ops in backfill', async () => {
    const qId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.purchase_recommendation_queue (id, company_id, item_id, recommended_quantity, requirement_date, status)
       VALUES ($1, $2, $3, 10, '2026-11-10', 'ORDERED')`,
      [qId, env.seed.companyAId, env.seed.itemId]
    );
    const shipBefore = (await env.admin.query('SELECT count(*)::int AS c FROM app.shipment')).rows[0].c;
    const prBefore = (await env.admin.query('SELECT count(*)::int AS c FROM app.purchase_requisition')).rows[0].c;

    const eventId = await insertActivation(env.admin, env.seed.companyAId, env.seed.memberAId, ['L1', 'L4']);
    const res = await runBackfill();
    expect(res.status).toBe(200);

    const shipAfter = (await env.admin.query('SELECT count(*)::int AS c FROM app.shipment')).rows[0].c;
    const prAfter = (await env.admin.query('SELECT count(*)::int AS c FROM app.purchase_requisition')).rows[0].c;
    expect(shipAfter).toBe(shipBefore);
    expect(prAfter).toBe(prBefore);

    const qStatus = (await env.admin.query('SELECT status FROM app.purchase_recommendation_queue WHERE id=$1', [qId])).rows[0].status;
    expect(qStatus).toBe('ORDERED');

    const ev = (await env.admin.query('SELECT status FROM app.outbox_event WHERE id=$1', [eventId])).rows[0];
    expect(ev.status).toBe('DELIVERED');
  });

  it('T4-6: missing or wrong cron secret returns 401 UNAUTHORIZED', async () => {
    const eventId = await insertActivation(env.admin, env.seed.companyAId, env.seed.memberAId, ['L2']);

    const resNoHeader = await runBackfill('');
    expect(resNoHeader.status).toBe(401);
    expect(resNoHeader.json.error.code).toBe('UNAUTHORIZED');

    const resWrongHeader = await runBackfill('wrong');
    expect(resWrongHeader.status).toBe(401);
    expect(resWrongHeader.json.error.code).toBe('UNAUTHORIZED');

    const ev = (await env.admin.query('SELECT status, attempt_count FROM app.outbox_event WHERE id=$1', [eventId])).rows[0];
    expect(ev.status).toBe('PENDING');
    expect(ev.attempt_count).toBe(0);
  });

  it('T4-7: F disabled -> backfill skips retroactive journal creation', async () => {
    await setW4(env.admin, env.seed.companyAId, ['F'], false);
    const seeded = await seedShipment(env);
    const shipRes = await shipOrder(logisticsRequest(env, '/api/v2/shipments', {
      ...seeded.legacyBody,
      tracking_no: crypto.randomUUID(),
    }));
    expect(shipRes.status).toBe(201);
    const extraShipId = (await shipRes.json()).shipment.id;

    const eventId = await insertActivation(env.admin, env.seed.companyAId, env.seed.memberAId, ['L2']);
    const res = await runBackfill();
    expect(res.status).toBe(200);

    const jExtra = (await env.admin.query("SELECT count(*)::int AS c FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=$1", [extraShipId])).rows[0].c;
    expect(jExtra).toBe(0);

    const ev = (await env.admin.query('SELECT status FROM app.outbox_event WHERE id=$1', [eventId])).rows[0];
    expect(ev.status).toBe('DELIVERED');
    await setW4(env.admin, env.seed.companyAId, ['F'], true);
  });

  it('claim_module_activation_events claims batches and ignores other topics', async () => {
    const otherId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.outbox_event (id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload)
       VALUES ($1, $2, 'other', 'company', $2, $3, '{}'::jsonb)`,
      [otherId, env.seed.companyAId, crypto.randomUUID()]
    );
    const id1 = await insertActivation(env.admin, env.seed.companyAId, env.seed.memberAId, ['L2']);
    const id2 = await insertActivation(env.admin, env.seed.companyAId, env.seed.memberAId, ['L2']);
    const id3 = await insertActivation(env.admin, env.seed.companyAId, env.seed.memberAId, ['L2']);

    const batch1 = (await env.admin.query('SELECT * FROM app.claim_module_activation_events(2)')).rows;
    expect(batch1.length).toBe(2);

    const batch2 = (await env.admin.query('SELECT * FROM app.claim_module_activation_events(10)')).rows;
    expect(batch2.length).toBe(1);

    const batch3 = (await env.admin.query('SELECT * FROM app.claim_module_activation_events(10)')).rows;
    expect(batch3.length).toBe(0);

    const otherRow = (await env.admin.query('SELECT status FROM app.outbox_event WHERE id=$1', [otherId])).rows[0];
    expect(otherRow.status).toBe('PENDING');
  });
});
