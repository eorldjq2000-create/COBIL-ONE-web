import { z } from 'zod';
import { todayKst } from '@/server/time/kstDate';
import { uuid, text, date, version, minutes, instant, assertOpenPeriod, conflict, lockRow,
  permission, saveDraft, unavailable, type Context } from './schema';

const identity = { id: uuid, row_version: version.optional() };
const asset = { equipment_id: uuid.nullable(), tooling_id: uuid.nullable() };
const counter = z.string().regex(/^\d{1,19}$/).refine((value) => BigInt(value) <= BigInt('9223372036854775807'));
const equipment = z.object({ action: z.literal('save_equipment'), ...identity,
  code: text, name: text, equipment_type: text }).strict();
const tooling = z.object({ action: z.literal('save_tooling'), ...identity,
  code: text, name: text, life_shots: counter.nullable(), current_shots: counter,
}).strict().refine((value) => value.life_shots === null || BigInt(value.current_shots) <= BigInt(value.life_shots));
const plan = z.object({ action: z.literal('save_plan'), ...identity, ...asset,
  cycle_type: text, cycle_value: minutes.refine((value) => Number(value) > 0), next_due_at: instant.nullable(),
}).strict().refine((value) => !!value.equipment_id !== !!value.tooling_id);
const work = z.object({ action: z.literal('save_work'), ...identity, ...asset,
  maintenance_plan_id: uuid.nullable(), scheduled_at: instant,
}).strict().refine((value) => !!value.equipment_id !== !!value.tooling_id);
const state = z.object({ action: z.literal('transition_work'), id: uuid, row_version: version,
  to: z.enum(['RELEASED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']), occurred_at: instant }).strict();
const downtime = z.object({ action: z.literal('record_downtime'), id: uuid, equipment_id: uuid,
  started_at: instant, ended_at: instant.nullable(), reason_code: text,
}).strict().refine((value) => value.ended_at === null || Date.parse(value.ended_at) > Date.parse(value.started_at));
const close = z.object({ action: z.literal('close_downtime'), id: uuid,
  row_version: version, ended_at: instant }).strict();
const cost = z.object({ action: z.literal('record_cost'), id: uuid, maintenance_work_order_id: uuid,
  work_row_version: version, source_id: uuid, cost_type: text, amount_krw: counter, occurred_on: date,
}).strict();
export const equipmentSchema = z.union([equipment, tooling, plan, work, state, downtime, close, cost]);

export function equipmentAccess(input: z.infer<typeof equipmentSchema>) {
  const tables = { save_equipment: 'equipment', save_tooling: 'tooling',
    save_plan: 'maintenance_plan', save_work: 'maintenance_work_order', transition_work: 'maintenance_work_order',
    record_downtime: 'downtime_event', close_downtime: 'downtime_event', record_cost: 'maintenance_cost' };
  return { resourceType: tables[input.action], action: input.action === 'transition_work' ? 'approve' :
    ('row_version' in input && input.row_version) ? 'update' : 'create' };
}

export async function processEquipment(ctx: Context & { input: z.infer<typeof equipmentSchema> }) {
  const input = ctx.input;
  const access = equipmentAccess(input);
  await permission(ctx, access.action, access.resourceType);
  if (input.action === 'save_equipment' || input.action === 'save_tooling') {
    const { action, id, row_version: expected, ...fields } = input;
    return saveDraft(ctx, action === 'save_equipment' ? 'equipment' : 'tooling', id, expected, fields, undefined, ['ACTIVE']);
  }
  if (input.action === 'save_plan' || input.action === 'save_work') {
    const target = input.equipment_id ? 'equipment' : 'tooling';
    const row = await lockRow(ctx, target, input.equipment_id ?? input.tooling_id!);
    if (row.status === 'RETIRED') conflict('ASSET_RETIRED');
    if (input.action === 'save_work' && input.maintenance_plan_id) {
      const source = await lockRow(ctx, 'maintenance_plan', input.maintenance_plan_id, undefined, 'equipment_id,tooling_id');
      if (source.status !== 'ACTIVE' || source.equipment_id !== input.equipment_id || source.tooling_id !== input.tooling_id) {
        conflict('MAINTENANCE_PLAN_MISMATCH');
      }
    }
    const { action, id, row_version: expected, ...fields } = input;
    return saveDraft(ctx, action === 'save_plan' ? 'maintenance_plan' : 'maintenance_work_order', id, expected,
      fields, action === 'save_work' ? 'MWO' : undefined, action === 'save_work' ? ['PLANNED'] : ['ACTIVE']);
  }
  if (input.action === 'transition_work') {
    const row = await lockRow(ctx, 'maintenance_work_order', input.id, input.row_version, 'started_at,equipment_id,tooling_id');
    const transitions: Record<string, string[]> = {
      PLANNED: ['RELEASED'], RELEASED: ['IN_PROGRESS'], IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
    };
    if (!transitions[row.status]?.includes(input.to)) conflict('MAINTENANCE_STATE_INVALID');
    const time = Date.parse(input.occurred_at);
    if (time > Date.now() || (input.to === 'COMPLETED' && (!row.started_at || time <= new Date(row.started_at).getTime()))) {
      conflict('MAINTENANCE_TIME_INVALID');
    }
    await assertOpenPeriod(ctx, todayKst(new Date(input.occurred_at)));
    return (await ctx.client.query(`UPDATE app.maintenance_work_order SET status=$2,
      started_at=CASE WHEN $2='IN_PROGRESS' THEN $3::timestamptz ELSE started_at END,
      completed_at=CASE WHEN $2='COMPLETED' THEN $3::timestamptz ELSE completed_at END,
      row_version=row_version+1,updated_by=$4,updated_at=clock_timestamp()
      WHERE id=$1 RETURNING id,status,row_version::text`, [input.id, input.to, input.occurred_at, ctx.memberId])).rows[0];
  }
  if (input.action === 'record_cost') {
    await lockRow(ctx, 'maintenance_work_order', input.maintenance_work_order_id, input.work_row_version);
    await assertOpenPeriod(ctx, input.occurred_on);
    unavailable('MAINTENANCE_FINANCE_NOT_INTEGRATED');
  }
  if (input.action === 'record_downtime') {
    const assetRow = await lockRow(ctx, 'equipment', input.equipment_id);
    if (assetRow.status === 'RETIRED') conflict('ASSET_RETIRED');
    if (Date.parse(input.started_at) > Date.now() || (input.ended_at && Date.parse(input.ended_at) > Date.now())) {
      conflict('DOWNTIME_TIME_INVALID');
    }
    await assertOpenPeriod(ctx, todayKst(new Date(input.started_at)));
    const overlap = await ctx.client.query(`SELECT id FROM app.downtime_event WHERE company_id=$1
      AND equipment_id=$2 AND cancelled_at IS NULL
      AND tstzrange(started_at,ended_at,'[)') && tstzrange($3::timestamptz,$4::timestamptz,'[)')`,
    [ctx.companyId, input.equipment_id, input.started_at, input.ended_at]);
    if (overlap.rows.length) conflict('DOWNTIME_OVERLAP');
    const result = await ctx.client.query(`INSERT INTO app.downtime_event
      (id,company_id,branch_id,equipment_id,started_at,ended_at,reason_code,created_by,updated_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING id,row_version::text`,
    [input.id, ctx.companyId, ctx.branchId ?? null, input.equipment_id,
      input.started_at, input.ended_at, input.reason_code, ctx.memberId]);
    if (!input.ended_at) await setEquipmentState(ctx, input.equipment_id, 'DOWN');
    return result.rows[0];
  }
  const source = (await ctx.client.query(`SELECT equipment_id FROM app.downtime_event
    WHERE company_id=$1 AND id=$2 AND branch_id IS NOT DISTINCT FROM $3::uuid AND cancelled_at IS NULL`,
  [ctx.companyId, input.id, ctx.branchId ?? null])).rows[0];
  if (!source) conflict('DOWNTIME_NOT_FOUND');
  await lockRow(ctx, 'equipment', source.equipment_id);
  const row = (await ctx.client.query(`SELECT started_at,ended_at,row_version::text FROM app.downtime_event
    WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL FOR UPDATE`, [ctx.companyId, input.id])).rows[0];
  if (!row || row.row_version !== input.row_version || row.ended_at) conflict('STALE_VERSION');
  if (Date.parse(input.ended_at) <= new Date(row.started_at).getTime() || Date.parse(input.ended_at) > Date.now()) {
    conflict('DOWNTIME_TIME_INVALID');
  }
  await assertOpenPeriod(ctx, todayKst(new Date(row.started_at)));
  await assertOpenPeriod(ctx, todayKst(new Date(input.ended_at)));
  const result = await ctx.client.query(`UPDATE app.downtime_event SET ended_at=$2,
    row_version=row_version+1,updated_by=$3,updated_at=clock_timestamp() WHERE id=$1 RETURNING id,row_version::text`,
  [input.id, input.ended_at, ctx.memberId]);
  await setEquipmentState(ctx, source.equipment_id, 'ACTIVE');
  return result.rows[0];
}

async function setEquipmentState(ctx: Context, id: string, status: 'ACTIVE' | 'DOWN') {
  await permission(ctx, 'update', 'equipment');
  await ctx.client.query(`UPDATE app.equipment SET status=$2,row_version=row_version+1,
    updated_by=$3,updated_at=clock_timestamp() WHERE id=$1`, [id, status, ctx.memberId]);
}

export function calculateEquipmentOee(plannedSeconds: number, downtimeSeconds: number) {
  const operatingSeconds = Math.max(0, plannedSeconds - downtimeSeconds);
  const availabilityRate = plannedSeconds > 0 ? Number((operatingSeconds / plannedSeconds).toFixed(4)) : 0;
  const performanceRate = 1.0;
  const qualityRate = 1.0;
  const oee = Number((availabilityRate * performanceRate * qualityRate).toFixed(4));
  return {
    availability_rate: availabilityRate,
    performance_rate: performanceRate,
    quality_rate: qualityRate,
    oee,
    oee_percent: Math.round(oee * 1000) / 10,
    downtime_seconds: downtimeSeconds,
    operating_seconds: operatingSeconds,
    planned_seconds: plannedSeconds,
  };
}
