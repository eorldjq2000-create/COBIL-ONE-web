import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  uuid, text, opt, numericStr, dateStr, tstz, jsonObject, stateful, PLAN_RUN_TRANSITIONS,
} from './production_planning_zod';

// 도메인 지도 11절: 수요예측·MPS·MRP·CRP (테이블 8개)
// 계산 엔진은 다음 묶음이라 여기서는 등록·전이만 한다.

export const demandForecastResource: ResourceDef = {
  name: 'demand-forecasts',
  readOnly: true,
  table: 'demand_forecast',
  resourceType: 'demand_forecast',
  createSchema: z.object({
    version_no: text(),
    basis_at: tstz(),
    algorithm_version: text(),
  }).strict(),
  updateSchema: z.object({ algorithm_version: text() }).partial().strict(),
  listColumns: ['version_no', 'basis_at', 'algorithm_version', 'status'],
  filters: ['version_no', 'status'],
  ...stateful('DRAFT', PLAN_RUN_TRANSITIONS),
  cancellable: false,
};

export const forecastBucketResource: ResourceDef = {
  name: 'forecast-buckets',
  readOnly: true,
  table: 'forecast_bucket',
  resourceType: 'forecast_bucket',
  createSchema: z.object({
    forecast_id: uuid(),
    item_id: uuid(),
    bucket_date: dateStr(),
    quantity: numericStr(20, 6, 'any'),
    confidence: opt(numericStr(5, 2, 'any')),
  }).strict(),
  updateSchema: z.object({
    quantity: numericStr(20, 6, 'any'),
    confidence: opt(numericStr(5, 2, 'any')),
  }).partial().strict(),
  listColumns: ['forecast_id', 'item_id', 'bucket_date', 'quantity', 'confidence'],
  filters: ['forecast_id', 'item_id', 'bucket_date'],
  cancellable: false,
};

export const mpsPlanResource: ResourceDef = {
  name: 'mps-plans',
  readOnly: true,
  table: 'mps_plan',
  resourceType: 'mps_plan',
  createSchema: z.object({
    version_no: text(),
    forecast_id: opt(uuid()),
    horizon_start: dateStr(),
    horizon_end: dateStr(),
  }).strict(),
  updateSchema: z.object({
    forecast_id: opt(uuid()),
    horizon_start: dateStr(),
    horizon_end: dateStr(),
  }).partial().strict(),
  listColumns: ['version_no', 'forecast_id', 'horizon_start', 'horizon_end', 'status'],
  filters: ['forecast_id', 'status', 'horizon_start'],
  ...stateful('DRAFT', PLAN_RUN_TRANSITIONS),
  cancellable: false,
};

export const mpsItemResource: ResourceDef = {
  name: 'mps-items',
  readOnly: true,
  table: 'mps_item',
  resourceType: 'mps_item',
  createSchema: z.object({
    mps_plan_id: uuid(),
    item_id: uuid(),
    bucket_date: dateStr(),
    planned_quantity: numericStr(20, 6, 'any'),
  }).strict(),
  updateSchema: z.object({ planned_quantity: numericStr(20, 6, 'any') }).partial().strict(),
  listColumns: ['mps_plan_id', 'item_id', 'bucket_date', 'planned_quantity'],
  filters: ['mps_plan_id', 'item_id', 'bucket_date'],
  cancellable: false,
};

// 런은 입력 기준시점·스냅숏을 보존해야 하므로 수정 없이 상태 전이만 한다.
// 테이블 기본 상태가 RUNNING 이라 도메인 지도의 첫 상태(DRAFT)가 아니라 RUNNING 으로 시작한다.
export const mrpRunResource: ResourceDef = {
  name: 'mrp-runs',
  readOnly: true,
  table: 'mrp_run',
  resourceType: 'mrp_run',
  hiddenColumns: ['input_snapshot'],
  createSchema: z.object({
    mps_plan_id: opt(uuid()),
    idempotency_key: text(),
    basis_at: tstz(),
    input_snapshot: jsonObject(),
  }).strict(),
  listColumns: ['mps_plan_id', 'idempotency_key', 'basis_at', 'version_no', 'algorithm_version', 'status'],
  filters: ['mps_plan_id', 'status'],
  ...stateful('RUNNING', PLAN_RUN_TRANSITIONS),
  cancellable: false,
};

export const mrpRequirementResource: ResourceDef = {
  name: 'mrp-requirements',
  readOnly: true,
  table: 'mrp_requirement',
  resourceType: 'mrp_requirement',
  createSchema: z.object({
    mrp_run_id: uuid(),
    item_id: uuid(),
    requirement_date: dateStr(),
    gross_quantity: numericStr(20, 6, 'any'),
    net_quantity: numericStr(20, 6, 'any'),
    proposed_action: text(),
  }).strict(),
  updateSchema: z.object({
    gross_quantity: numericStr(20, 6, 'any'),
    net_quantity: numericStr(20, 6, 'any'),
    proposed_action: text(),
  }).partial().strict(),
  listColumns: ['mrp_run_id', 'item_id', 'requirement_date', 'gross_quantity', 'net_quantity', 'proposed_action'],
  filters: ['mrp_run_id', 'item_id', 'requirement_date'],
  cancellable: false,
};

export const crpRunResource: ResourceDef = {
  name: 'crp-runs',
  readOnly: true,
  table: 'crp_run',
  resourceType: 'crp_run',
  hiddenColumns: ['input_snapshot'],
  createSchema: z.object({
    mrp_run_id: opt(uuid()),
    idempotency_key: text(),
    basis_at: tstz(),
  }).strict(),
  listColumns: ['mrp_run_id', 'idempotency_key', 'basis_at', 'period_start', 'period_end', 'status'],
  filters: ['mrp_run_id', 'status'],
  ...stateful('RUNNING', PLAN_RUN_TRANSITIONS),
  cancellable: false,
};

export const crpLoadResource: ResourceDef = {
  name: 'crp-loads',
  readOnly: true,
  table: 'crp_load',
  resourceType: 'crp_load',
  createSchema: z.object({
    crp_run_id: uuid(),
    work_center_id: uuid(),
    bucket_date: dateStr(),
    capacity_minutes: numericStr(20, 4, 'any'),
    load_minutes: numericStr(20, 4, 'any'),
  }).strict(),
  updateSchema: z.object({
    capacity_minutes: numericStr(20, 4, 'any'),
    load_minutes: numericStr(20, 4, 'any'),
  }).partial().strict(),
  listColumns: ['crp_run_id', 'work_center_id', 'bucket_date', 'capacity_minutes', 'load_minutes', 'overloaded'],
  filters: ['crp_run_id', 'work_center_id', 'bucket_date'],
  cancellable: false,
};

export const planningResources: ResourceDef[] = [
  demandForecastResource, forecastBucketResource, mpsPlanResource, mpsItemResource,
  mrpRunResource, mrpRequirementResource, crpRunResource, crpLoadResource,
];
