import { z } from 'zod';
import type { ResourceDef } from '../types';
import { date, integer, requiredText, text, timestamp, uuid } from './quality_finance_values';

const fiscalYear = z.object({
  year_code: requiredText,
  starts_on: date,
  ends_on: date,
}).strict();

const closingLock = z.object({
  module_type: z.enum(['SALES', 'PURCHASE', 'INVENTORY', 'PAYROLL', 'ACCOUNTING', 'MRP', 'ATTENDANCE']),
  lock_year_month: date,
  is_locked: z.boolean().optional(),
  locked_at: timestamp.optional(),
  locked_by: uuid.nullable().optional(),
}).strict();

const account = z.object({
  code: requiredText,
  name: requiredText,
  account_type: requiredText,
  normal_side: z.enum(['DEBIT', 'CREDIT']),
  control_type: text.nullable().optional(),
  valid_from: date,
  valid_to: date.nullable().optional(),
}).strict();

const dimension = z.object({
  dimension_type: requiredText,
  code: requiredText,
  name: requiredText,
  valid_from: date,
  valid_to: date.nullable().optional(),
}).strict();

export const accountingResources: ResourceDef[] = [
  {
    name: 'fiscal-years',
    table: 'fiscal_year',
    resourceType: 'fiscal_year',
    readOnly: true,
    createSchema: fiscalYear,
    updateSchema: fiscalYear.omit({ year_code: true }).partial().strict(),
    listColumns: ['year_code', 'starts_on', 'ends_on', 'status', 'created_at', 'updated_at'],
    filters: ['status', 'starts_on'],
    initialStatus: 'OPEN',
    transitions: { OPEN: ['CLOSED'] },
    editableStatuses: ['OPEN'],
    cancellable: true,
    cancelStatuses: [], // 범용 취소 막음 — 회계연도는 마감으로만 닫는다
  },
  {
    name: 'accounting-periods',
    table: 'accounting_period',
    resourceType: 'accounting_period',
    // CLOSED 회계연도의 하위 기간을 범용 쓰기로 우회하지 못하게 한다.
    readOnly: true,
    createSchema: z.object({
      fiscal_year_id: uuid,
      period_no: integer,
      starts_on: date,
      ends_on: date,
      closed_at: timestamp.nullable().optional(),
      closed_by: uuid.nullable().optional(),
      reopened_at: timestamp.nullable().optional(),
      reopen_reason: text.nullable().optional(),
    }).strict(),
    listColumns: ['fiscal_year_id', 'period_no', 'starts_on', 'ends_on', 'status', 'closed_at'],
    filters: ['fiscal_year_id', 'status', 'starts_on'],
    initialStatus: 'OPEN',
    transitions: { OPEN: ['CLOSED'] },
    editableStatuses: ['OPEN'],
    cancellable: false,
  },
  {
    name: 'module-closing-locks',
    table: 'module_closing_lock',
    resourceType: 'module_closing_lock',
    readOnly: true,
    createSchema: closingLock,
    updateSchema: closingLock.omit({ module_type: true, lock_year_month: true }).partial().strict(),
    listColumns: ['module_type', 'lock_year_month', 'is_locked', 'locked_at', 'locked_by', 'created_at'],
    filters: ['lock_year_month'],
    cancellable: true,
  },
  {
    name: 'accounts',
    table: 'account',
    resourceType: 'account',
    createSchema: account,
    updateSchema: account.omit({ code: true, valid_from: true }).partial().strict(),
    listColumns: ['code', 'name', 'account_type', 'normal_side', 'control_type', 'valid_from', 'valid_to', 'status'],
    filters: ['status', 'valid_from'],
    initialStatus: 'ACTIVE',
    editableStatuses: ['ACTIVE'],
    cancellable: true,
  },
  {
    name: 'accounting-dimensions',
    table: 'accounting_dimension',
    resourceType: 'accounting_dimension',
    createSchema: dimension,
    updateSchema: dimension.omit({ dimension_type: true, code: true, valid_from: true }).partial().strict(),
    listColumns: ['dimension_type', 'code', 'name', 'valid_from', 'valid_to', 'created_at'],
    filters: ['valid_from'],
    cancellable: true,
  },
];
