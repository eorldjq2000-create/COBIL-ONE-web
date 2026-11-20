import { z } from 'zod';
import type { ResourceDef } from '../types';
import { f, nullable, withDefault } from './hr_approval_fields';
import { validPattern } from '@/server/hr/w4/schema';

// 인사 1b/3: 교대 패턴·배정·휴가정책 (도메인 지도 21절)

const patternFields = z
  .object({
    code: f.rtext(50),
    name: f.rtext(200),
    start_time: f.time(),
    end_time: f.time(),
    break_minutes: withDefault(f.int(0)),
    color: nullable(f.text(50)),
  })
  .strict();
const patternCreate = patternFields.refine(value => validPattern({ ...value, break_minutes: value.break_minutes ?? 60 }));

export const shiftPatternsResource: ResourceDef = {
  name: 'shift-patterns',
  table: 'shift_pattern',
  resourceType: 'shift_pattern',
  createSchema: patternCreate,
  updateSchema: patternFields.omit({ code: true }).partial().strict(),
  listColumns: ['code', 'name', 'start_time', 'end_time', 'break_minutes'],
  filters: ['code', 'status'],
  cancellable: true,
};

const assignCreate = z
  .object({
    employee_id: f.uuid(),
    shift_pattern_id: f.uuid(),
    work_date: f.date(),
    notes: nullable(f.text()),
  })
  .strict();

export const shiftAssignmentsResource: ResourceDef = {
  name: 'shift-assignments',
  table: 'shift_assignment',
  resourceType: 'shift_assignment',
  createSchema: assignCreate,
  updateSchema: assignCreate.pick({ notes: true }).partial().strict(),
  listColumns: ['employee_id', 'shift_pattern_id', 'work_date', 'notes'],
  filters: ['employee_id', 'shift_pattern_id', 'work_date'],
  cancellable: true,
};

const policyCreate = z
  .object({
    code: f.rtext(50),
    name: f.rtext(200),
    accrual_rule: z.object({}).strict(),
    valid_from: f.date(),
    valid_to: nullable(f.date()),
  })
  .strict();

export const leavePoliciesResource: ResourceDef = {
  name: 'leave-policies',
  table: 'leave_policy',
  resourceType: 'leave_policy',
  createSchema: policyCreate,
  updateSchema: policyCreate
    .pick({ name: true, accrual_rule: true, valid_to: true })
    .partial()
    .strict(),
  listColumns: ['code', 'name', 'valid_from', 'valid_to'],
  filters: ['code', 'valid_from'],
  cancellable: true,
};

export const hrShiftPolicyResources: ResourceDef[] = [
  shiftPatternsResource,
  shiftAssignmentsResource,
  leavePoliciesResource,
];
