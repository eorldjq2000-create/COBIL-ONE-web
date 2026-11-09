import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  uuid, text, opt, bigintStr, numericStr, int4, dateStr, tstz, jsonObject, stateful,
} from './production_planning_zod';

// 도메인 지도 9절 중 생산오더·실적·원가 (production_planning_prod.ts 에서 분리)

export const productionOrderResource: ResourceDef = {
  name: 'production-orders',
  table: 'production_order',
  resourceType: 'production_order',
  readOnly: true, // 전용 완료에서 수불·실적·WIP를 함께 게시해야 한다.
  documentType: 'PRD',
  createSchema: z.object({
    item_id: uuid(),
    bom_id: uuid(),
    routing_id: opt(uuid()),
    planned_quantity: numericStr(20, 6, 'pos'),
    due_date: opt(dateStr()),
  }).strict(),
  updateSchema: z.object({
    routing_id: opt(uuid()),
    planned_quantity: numericStr(20, 6, 'pos'),
    due_date: opt(dateStr()),
  }).partial().strict(),
  listColumns: ['document_no', 'item_id', 'bom_id', 'routing_id', 'planned_quantity', 'due_date', 'status'],
  filters: ['item_id', 'bom_id', 'status', 'due_date'],
  ...stateful('PLANNED', {
    PLANNED: ['RELEASED'],
    RELEASED: ['IN_PROGRESS'],
    IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  }),
  cancellable: false,
};

export const productionOperationResource: ResourceDef = {
  name: 'production-operations',
  table: 'production_operation',
  resourceType: 'production_operation',
  readOnly: true,
  createSchema: z.object({
    production_order_id: uuid(),
    operation_no: int4(),
    started_at: opt(tstz()),
    ended_at: opt(tstz()),
    labor_minutes: opt(numericStr(20, 4, 'any')),
  }).strict(),
  updateSchema: z.object({
    started_at: opt(tstz()),
    ended_at: opt(tstz()),
    labor_minutes: opt(numericStr(20, 4, 'any')),
  }).partial().strict(),
  listColumns: ['production_order_id', 'operation_no', 'started_at', 'ended_at', 'labor_minutes', 'status'],
  filters: ['production_order_id', 'status'],
  cancellable: false,
};

// stock_movement_id 는 수불 게시가 채우는 연결 열이라 요청 본문에서 받지 않는다.
export const productionMaterialResource: ResourceDef = {
  name: 'production-materials',
  table: 'production_material',
  resourceType: 'production_material',
  readOnly: true,
  createSchema: z.object({
    production_order_id: uuid(),
    item_id: uuid(),
    planned_quantity: numericStr(20, 6, 'any'),
    actual_quantity: opt(numericStr(20, 6, 'any')),
  }).strict(),
  updateSchema: z.object({
    planned_quantity: numericStr(20, 6, 'any'),
    actual_quantity: opt(numericStr(20, 6, 'any')),
  }).partial().strict(),
  listColumns: ['production_order_id', 'item_id', 'planned_quantity', 'actual_quantity', 'stock_movement_id'],
  filters: ['production_order_id', 'item_id'],
  cancellable: false,
};

// 산출은 수불의 원천이라 수정 없이 취소 후 재등록으로만 정정한다(updateSchema 생략).
export const productionOutputResource: ResourceDef = {
  name: 'production-outputs',
  table: 'production_output',
  resourceType: 'production_output',
  readOnly: true,
  createSchema: z.object({
    production_order_id: uuid(),
    item_id: uuid(),
    output_type: z.enum(['PRODUCT', 'BYPRODUCT', 'SCRAP']),
    quantity: numericStr(20, 6, 'pos'),
  }).strict(),
  listColumns: ['production_order_id', 'item_id', 'output_type', 'quantity', 'stock_movement_id'],
  filters: ['production_order_id', 'item_id', 'output_type'],
  cancellable: false,
};

// WIP 이벤트는 실제원가의 원천인 추가 전용 이벤트라 읽기 전용이다.
export const wipEventResource: ResourceDef = {
  name: 'wip-events',
  table: 'wip_event',
  resourceType: 'wip_event',
  readOnly: true,
  createSchema: z.object({
    production_order_id: uuid(),
    event_type: text(),
    amount_krw: bigintStr('any'),
    occurred_at: tstz(),
    source_type: text(),
    source_id: uuid(),
  }).strict(),
  listColumns: ['production_order_id', 'event_type', 'amount_krw', 'occurred_at', 'source_type', 'source_id'],
  filters: ['production_order_id', 'event_type'],
  cancellable: false,
};

export const costRunResource: ResourceDef = {
  name: 'cost-runs',
  table: 'cost_run',
  resourceType: 'cost_run',
  readOnly: true, // 계산은 엔진, POSTED는 F의 원자 전표 경계를 거친다.
  documentType: 'CST',
  docDateColumn: 'period_end',
  hiddenColumns: ['input_snapshot'],
  createSchema: z.object({
    period_start: dateStr(),
    period_end: dateStr(),
    input_snapshot: jsonObject(),
    formula_version: text(),
  }).strict(),
  updateSchema: z.object({
    input_snapshot: jsonObject(),
    formula_version: text(),
  }).partial().strict(),
  listColumns: ['document_no', 'period_start', 'period_end', 'formula_version', 'total_actual_cost_krw', 'status'],
  filters: ['status', 'period_start'],
  ...stateful('DRAFT', { DRAFT: ['CALCULATED'], CALCULATED: ['POSTED'] }),
  cancellable: false,
};

// 확정(POSTED) 상태가 있는 원가런의 하위 행이라 읽기 전용이다.
export const costComponentResource: ResourceDef = {
  name: 'cost-components',
  table: 'cost_component',
  resourceType: 'cost_component',
  readOnly: true,
  createSchema: z.object({
    cost_run_id: uuid(),
    production_order_id: opt(uuid()),
    component_type: z.enum(['MATERIAL', 'LABOR', 'EXPENSE', 'OVERHEAD']),
    amount_krw: bigintStr('any'),
    allocation_basis: jsonObject().optional(),
  }).strict(),
  listColumns: ['cost_run_id', 'production_order_id', 'component_type', 'amount_krw', 'allocation_basis'],
  filters: ['cost_run_id', 'production_order_id', 'component_type'],
  cancellable: false,
};

export const productionOrderResources: ResourceDef[] = [
  productionOrderResource, productionOperationResource, productionMaterialResource,
  productionOutputResource, wipEventResource, costRunResource, costComponentResource,
];
