import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, text, opt, numericStr, int4, dateStr, stateful } from './production_planning_zod';

// 도메인 지도 9절: 생산·BOM·공정·WIP·원가 (테이블 11개 중 BOM·라우팅 4개. 나머지는 production_planning_order.ts)

export const bomResource: ResourceDef = {
  name: 'boms',
  table: 'bom',
  resourceType: 'bom',
  readOnly: true, // W4 전용 저장/승인만 허용한다.
  createSchema: z.object({
    item_id: uuid(),
    revision: text(),
    valid_from: dateStr(),
    valid_to: opt(dateStr()),
    yield_rate: numericStr(12, 6, 'any').optional(),
  }).strict(),
  updateSchema: z.object({
    valid_from: dateStr(),
    valid_to: opt(dateStr()),
    yield_rate: numericStr(12, 6, 'any'),
  }).partial().strict(),
  listColumns: ['item_id', 'revision', 'valid_from', 'valid_to', 'yield_rate', 'status'],
  filters: ['item_id', 'status', 'valid_from'],
  ...stateful('DRAFT', { DRAFT: ['APPROVED'], APPROVED: ['OBSOLETE'] }),
  cancellable: false,
};

// 승인(APPROVED) 상태가 있는 BOM 의 하위 행이라 범용 장치로는 쓰기를 막는다.
export const bomComponentResource: ResourceDef = {
  name: 'bom-components',
  table: 'bom_component',
  resourceType: 'bom_component',
  readOnly: true,
  createSchema: z.object({
    bom_id: uuid(),
    component_item_id: uuid(),
    quantity: numericStr(20, 6, 'pos'),
    scrap_rate: numericStr(9, 6, 'any').optional(),
    substitute_group: opt(text()),
  }).strict(),
  listColumns: ['bom_id', 'component_item_id', 'quantity', 'scrap_rate', 'substitute_group'],
  filters: ['bom_id', 'component_item_id'],
  cancellable: false,
};

export const routingResource: ResourceDef = {
  name: 'routings',
  table: 'routing',
  resourceType: 'routing',
  readOnly: true,
  createSchema: z.object({ code: text(), revision: text(), item_id: opt(uuid()) }).strict(),
  listColumns: ['code', 'revision', 'status', 'item_id'],
  filters: ['code', 'status', 'item_id'],
  cancellable: false,
};

export const routingOperationResource: ResourceDef = {
  name: 'routing-operations',
  table: 'routing_operation',
  resourceType: 'routing_operation',
  readOnly: true, // 승인된 부모의 공정행 변경을 차단한다.
  createSchema: z.object({
    routing_id: uuid(),
    sequence_no: int4(),
    operation_code: text(),
    work_center_id: opt(uuid()),
    setup_minutes: numericStr(20, 4, 'any').optional(),
    run_minutes: numericStr(20, 4, 'any').optional(),
  }).strict(),
  updateSchema: z.object({
    operation_code: text(),
    work_center_id: opt(uuid()),
    setup_minutes: numericStr(20, 4, 'any'),
    run_minutes: numericStr(20, 4, 'any'),
  }).partial().strict(),
  listColumns: ['routing_id', 'sequence_no', 'operation_code', 'work_center_id', 'setup_minutes', 'run_minutes'],
  filters: ['routing_id', 'operation_code'],
  cancellable: false,
};

export const productionResources: ResourceDef[] = [
  bomResource, bomComponentResource, routingResource, routingOperationResource,
];
