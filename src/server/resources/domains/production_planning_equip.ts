import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  uuid, text, opt, bigintStr, numericStr, tstz, stateful,
} from './production_planning_zod';

// 도메인 지도 13절: 설비·금형·예방보전 (테이블 6개)

const ASSET_TRANSITIONS = { ACTIVE: ['DOWN'], DOWN: ['RETIRED'] };

export const equipmentResource: ResourceDef = {
  name: 'equipment',
  readOnly: true,
  table: 'equipment',
  resourceType: 'equipment',
  createSchema: z.object({
    code: text(),
    name: text(),
    equipment_type: text(),
  }).strict(),
  updateSchema: z.object({ name: text(), equipment_type: text() }).partial().strict(),
  listColumns: ['code', 'name', 'equipment_type', 'crp_daily_hours', 'crp_equipment_count', 'status'],
  filters: ['code', 'equipment_type', 'status'],
  ...stateful('ACTIVE', ASSET_TRANSITIONS),
  cancellable: false,
};

export const toolingResource: ResourceDef = {
  name: 'toolings',
  readOnly: true,
  table: 'tooling',
  resourceType: 'tooling',
  createSchema: z.object({
    code: text(),
    name: text(),
    life_shots: opt(bigintStr('nonneg')),
    current_shots: bigintStr('nonneg').optional(),
  }).strict(),
  updateSchema: z.object({
    name: text(),
    life_shots: opt(bigintStr('nonneg')),
    current_shots: bigintStr('nonneg'),
  }).partial().strict(),
  listColumns: ['code', 'name', 'life_shots', 'current_shots', 'status'],
  filters: ['code', 'status'],
  ...stateful('ACTIVE', ASSET_TRANSITIONS),
  cancellable: false,
};

export const maintenancePlanResource: ResourceDef = {
  name: 'maintenance-plans',
  readOnly: true,
  table: 'maintenance_plan',
  resourceType: 'maintenance_plan',
  createSchema: z.object({
    equipment_id: opt(uuid()),
    tooling_id: opt(uuid()),
    cycle_type: text(),
    cycle_value: numericStr(20, 4, 'pos'),
    next_due_at: opt(tstz()),
  }).strict(),
  updateSchema: z.object({
    cycle_type: text(),
    cycle_value: numericStr(20, 4, 'pos'),
    next_due_at: opt(tstz()),
  }).partial().strict(),
  listColumns: ['equipment_id', 'tooling_id', 'cycle_type', 'cycle_value', 'next_due_at', 'status'],
  filters: ['equipment_id', 'tooling_id', 'status'],
  cancellable: false,
};

export const maintenanceWorkOrderResource: ResourceDef = {
  name: 'maintenance-work-orders',
  readOnly: true,
  table: 'maintenance_work_order',
  resourceType: 'maintenance_work_order',
  documentType: 'MWO',
  createSchema: z.object({
    maintenance_plan_id: opt(uuid()),
    equipment_id: opt(uuid()),
    tooling_id: opt(uuid()),
    scheduled_at: opt(tstz()),
    started_at: opt(tstz()),
    completed_at: opt(tstz()),
  }).strict(),
  updateSchema: z.object({
    scheduled_at: opt(tstz()),
    started_at: opt(tstz()),
    completed_at: opt(tstz()),
  }).partial().strict(),
  listColumns: [
    'document_no', 'maintenance_plan_id', 'equipment_id', 'tooling_id', 'scheduled_at', 'completed_at', 'status',
  ],
  filters: ['maintenance_plan_id', 'equipment_id', 'tooling_id', 'status', 'scheduled_at'],
  ...stateful('PLANNED', {
    PLANNED: ['RELEASED'],
    RELEASED: ['IN_PROGRESS'],
    IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  }),
  cancellable: false,
};

export const downtimeEventResource: ResourceDef = {
  name: 'downtime-events',
  readOnly: true,
  table: 'downtime_event',
  resourceType: 'downtime_event',
  createSchema: z.object({
    equipment_id: uuid(),
    started_at: tstz(),
    ended_at: opt(tstz()),
    reason_code: text(),
  }).strict(),
  updateSchema: z.object({ ended_at: opt(tstz()), reason_code: text() }).partial().strict(),
  listColumns: ['equipment_id', 'started_at', 'ended_at', 'reason_code'],
  filters: ['equipment_id'],
  cancellable: false,
};

// 금액(amount_krw)은 등록 후 바꾸지 않는다. 정정은 취소 후 재등록.
export const maintenanceCostResource: ResourceDef = {
  name: 'maintenance-costs',
  readOnly: true,
  table: 'maintenance_cost',
  resourceType: 'maintenance_cost',
  createSchema: z.object({
    maintenance_work_order_id: uuid(),
    cost_type: text(),
    amount_krw: bigintStr('nonneg'),
    source_type: opt(text()),
    source_id: opt(uuid()),
  }).strict(),
  updateSchema: z.object({ cost_type: text(), source_type: opt(text()) }).partial().strict(),
  listColumns: ['maintenance_work_order_id', 'cost_type', 'amount_krw', 'source_type', 'source_id'],
  filters: ['maintenance_work_order_id', 'cost_type'],
  cancellable: false,
};

export const equipmentResources: ResourceDef[] = [
  equipmentResource, toolingResource, maintenancePlanResource,
  maintenanceWorkOrderResource, downtimeEventResource, maintenanceCostResource,
];
