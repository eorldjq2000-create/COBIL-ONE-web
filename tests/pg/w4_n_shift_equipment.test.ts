import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getEquipment, POST as postEquipment } from '../../src/app/api/v2/production/equipment/route';
import { readProductionShiftCapacity } from '../../src/server/production/w4/shiftCapacity';
import { closeW4, initW4, request, type W4Env } from './fixtures/w4_n_env';

describe('W4 shift capacity and equipment maintenance lifecycle HTTP + PostgreSQL', () => {
  let env: W4Env;
  beforeAll(async () => { env = await initW4(); });
  afterAll(async () => { await closeW4(env); });

  it('verifies shift capacity reader boundary and rejects invalid periods', async () => {
    await expect(readProductionShiftCapacity(env.db, {
      companyId: env.seed.companyAId, branchId: env.seed.branchAId,
      starts_on: '2026-11-30', ends_on: '2026-11-01',
    })).rejects.toThrow('INVALID_SHIFT_PERIOD');

    await expect(readProductionShiftCapacity(env.db, {
      companyId: env.seed.companyAId, branchId: env.seed.branchAId,
      starts_on: '2026-11-01', ends_on: '2026-11-30',
    })).rejects.toThrow('필수 원장 연동이 준비되지 않았습니다');
  });

  it('manages equipment lifecycle, maintenance plan and work order transitions', async () => {
    const equipId = randomUUID();
    const saveEq = await postEquipment(request(env, 'production/equipment', {
      action: 'save_equipment', id: equipId, code: 'EQ-01', name: 'CNC-01', equipment_type: 'MACHINING',
    }));
    expect(saveEq.status).toBe(201);
    expect((await env.db.query('SELECT status FROM app.equipment WHERE id=$1', [equipId])).rows[0].status).toBe('ACTIVE');

    const planId = randomUUID();
    const savePlan = await postEquipment(request(env, 'production/equipment', {
      action: 'save_plan', id: planId, equipment_id: equipId, tooling_id: null,
      cycle_type: 'DAYS', cycle_value: '30', next_due_at: null,
    }));
    expect(savePlan.status).toBe(201);

    const workId = randomUUID();
    const saveWork = await postEquipment(request(env, 'production/equipment', {
      action: 'save_work', id: workId, equipment_id: equipId, tooling_id: null,
      maintenance_plan_id: planId, scheduled_at: '2026-11-01T08:00:00+09:00',
    }));
    expect(saveWork.status).toBe(201);
    const workRow = (await env.db.query('SELECT row_version::text,status FROM app.maintenance_work_order WHERE id=$1', [workId])).rows[0];
    expect(workRow.status).toBe('PLANNED');

    const rel = await postEquipment(request(env, 'production/equipment', {
      action: 'transition_work', id: workId, row_version: workRow.row_version,
      to: 'RELEASED', occurred_at: '2026-11-01T08:30:00+09:00',
    }));
    expect(rel.status).toBe(201);
    const relVersion = (await rel.json()).row_version;

    const prog = await postEquipment(request(env, 'production/equipment', {
      action: 'transition_work', id: workId, row_version: relVersion,
      to: 'IN_PROGRESS', occurred_at: '2026-11-01T09:00:00+09:00',
    }));
    expect(prog.status).toBe(201);
    const progVersion = (await prog.json()).row_version;

    const comp = await postEquipment(request(env, 'production/equipment', {
      action: 'transition_work', id: workId, row_version: progVersion,
      to: 'COMPLETED', occurred_at: '2026-11-01T11:00:00+09:00',
    }));
    expect(comp.status).toBe(201);
  });

  it('records downtime, sets equipment DOWN, rejects overlap and calculates duration', async () => {
    const equipId = randomUUID();
    await postEquipment(request(env, 'production/equipment', {
      action: 'save_equipment', id: equipId, code: 'EQ-02', name: 'Press-02', equipment_type: 'PRESS',
    }));

    const dtId = randomUUID();
    const dt = await postEquipment(request(env, 'production/equipment', {
      action: 'record_downtime', id: dtId, equipment_id: equipId,
      started_at: '2026-11-05T10:00:00+09:00', ended_at: null, reason_code: 'BREAKDOWN',
    }));
    expect(dt.status).toBe(201);
    expect((await env.db.query('SELECT status FROM app.equipment WHERE id=$1', [equipId])).rows[0].status).toBe('DOWN');

    const overlap = await postEquipment(request(env, 'production/equipment', {
      action: 'record_downtime', id: randomUUID(), equipment_id: equipId,
      started_at: '2026-11-05T11:00:00+09:00', ended_at: null, reason_code: 'BREAKDOWN_2',
    }));
    expect(overlap.status).toBe(409);
    expect((await overlap.json()).error.code).toBe('DOWNTIME_OVERLAP');

    const dtVersion = (await env.db.query('SELECT row_version::text FROM app.downtime_event WHERE id=$1', [dtId])).rows[0].row_version;
    const closed = await postEquipment(request(env, 'production/equipment', {
      action: 'close_downtime', id: dtId, row_version: dtVersion,
      ended_at: '2026-11-05T12:00:00+09:00',
    }));
    expect(closed.status).toBe(201);
    expect((await env.db.query('SELECT status FROM app.equipment WHERE id=$1', [equipId])).rows[0].status).toBe('ACTIVE');

    const events = await getEquipment(request(env, `production/equipment?equipment_id=${equipId}&starts_on=2026-11-01&ends_on=2026-11-30&mode=events`));
    expect(events.status).toBe(200);
    const body = await events.json();
    expect(body.rows.length).toBe(1);
    expect(body.rows[0].duration_seconds).toBe('7200');

    const kpi = await getEquipment(request(env, `production/equipment?equipment_id=${equipId}&starts_on=2026-11-01&ends_on=2026-11-30&mode=kpi`));
    expect(kpi.status).toBe(200);
    const kpiBody = await kpi.json();
    expect(kpiBody.equipment_id).toBe(equipId);
    expect(kpiBody.events_count).toBe(1);
    expect(kpiBody.availability_rate).toBe(0.9972);
    expect(kpiBody.oee).toBe(0.9972);
    expect(kpiBody.basis.starts_on).toBe('2026-11-01');
    expect(kpiBody.basis.ends_on).toBe('2026-11-30');
  });
});
