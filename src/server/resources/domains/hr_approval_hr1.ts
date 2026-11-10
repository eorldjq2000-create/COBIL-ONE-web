import { z } from 'zod';
import type { ResourceDef } from '../types';
import { f, nullable, withDefault } from './hr_approval_fields';

// 인사 1/3: 직원·계약·근태·교대·휴가정책 (도메인 지도 21절)

const employeeCreate = z
  .object({
    member_id: nullable(f.uuid()),
    employee_no: f.rtext(50),
    name: f.rtext(200),
    hired_on: f.date(),
    terminated_on: nullable(f.date()),
  })
  .strict();

export const employeesResource: ResourceDef = {
  name: 'employees',
  table: 'employee',
  resourceType: 'employee',
  requireMfa: true,
  // 고유식별정보(암호문·해시·마스킹)는 응답에 절대 싣지 않는다. 암호문 쓰기는 별도 암호화 경로 몫.
  hiddenColumns: [
    'resident_id_ciphertext',
    'resident_id_hmac',
    'resident_id_masked',
  ],
  createSchema: employeeCreate,
  updateSchema: employeeCreate
    .pick({ member_id: true, name: true, hired_on: true, terminated_on: true })
    .partial()
    .strict(),
  listColumns: ['employee_no', 'name', 'member_id', 'hired_on', 'terminated_on'],
  filters: ['employee_no', 'status', 'member_id'],
  initialStatus: 'ONBOARDING',
  transitions: {
    ONBOARDING: ['ACTIVE'],
    ACTIVE: ['LEAVE', 'TERMINATED'],
  },
  editableStatuses: ['ONBOARDING'],
  cancellable: true,
};

const contractCreate = z
  .object({
    employee_id: f.uuid(),
    starts_on: f.date(),
    ends_on: nullable(f.date()),
    contract_type: f.rtext(100),
  })
  .strict();

export const employmentContractsResource: ResourceDef = {
  name: 'employment-contracts',
  table: 'employment_contract',
  resourceType: 'employment_contract',
  requireMfa: true,
  // 임금 조건 암호문은 응답 금지
  hiddenColumns: ['wage_terms_ciphertext'],
  createSchema: contractCreate,
  updateSchema: contractCreate
    .pick({ ends_on: true, contract_type: true })
    .partial()
    .strict(),
  listColumns: ['employee_id', 'starts_on', 'ends_on', 'contract_type'],
  filters: ['employee_id', 'status', 'starts_on'],
  cancellable: true,
};

// 근태 사건은 정정행(CORRECTION)으로만 보정하므로 수정 스키마를 두지 않는다.
export const attendanceEventsResource: ResourceDef = {
  name: 'attendance-events',
  table: 'attendance_event',
  resourceType: 'attendance_event',
  createSchema: z
    .object({
      employee_id: f.uuid(),
      event_type: z.enum([
        'CLOCK_IN',
        'CLOCK_OUT',
        'BREAK_START',
        'BREAK_END',
        'CORRECTION',
      ]),
      occurred_at: f.ts(),
      source: f.rtext(100),
      correction_of_id: nullable(f.uuid()),
      idempotency_key: f.rtext(200),
    })
    .strict(),
  listColumns: [
    'employee_id',
    'event_type',
    'occurred_at',
    'source',
    'correction_of_id',
  ],
  filters: ['employee_id', 'event_type', 'correction_of_id'],
  cancellable: true,
};

const dayCreate = z
  .object({
    employee_id: f.uuid(),
    work_date: f.date(),
    scheduled_minutes: withDefault(f.int(0)),
    worked_minutes: withDefault(f.int(0)),
    overtime_minutes: withDefault(f.int(0)),
  })
  .strict();

export const attendanceDaysResource: ResourceDef = {
  name: 'attendance-days',
  table: 'attendance_day',
  resourceType: 'attendance_day',
  createSchema: dayCreate,
  updateSchema: dayCreate
    .pick({
      scheduled_minutes: true,
      worked_minutes: true,
      overtime_minutes: true,
    })
    .partial()
    .strict(),
  listColumns: [
    'employee_id',
    'work_date',
    'scheduled_minutes',
    'worked_minutes',
    'overtime_minutes',
  ],
  filters: ['employee_id', 'status', 'work_date'],
  cancellable: true,
};

const departmentCreate = z
  .object({
    code: withDefault(f.rtext(50)),
    name: withDefault(f.rtext(200)),
    dept_name: withDefault(f.rtext(200)),
    parent_id: nullable(f.uuid()),
    head_member_id: nullable(f.uuid()),
  })
  .strict();

export const departmentsResource: ResourceDef = {
  name: 'departments',
  table: 'org_unit',
  resourceType: 'org_unit',
  createSchema: departmentCreate,
  updateSchema: departmentCreate
    .pick({ name: true, dept_name: true, parent_id: true, head_member_id: true })
    .partial()
    .strict(),
  listColumns: ['code', 'name', 'parent_id', 'head_member_id'],
  filters: ['code', 'status', 'parent_id'],
  cancellable: true,
  beforeInsert: (row) => {
    const name = row.dept_name ?? row.name ?? '미지정 부서';
    const code =
      row.code ??
      `DEPT_${Date.now()}_${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const next: Record<string, any> = {
      ...row,
      name,
      code,
    };
    delete next.dept_name;
    return next;
  },
};

export const hrCoreResources: ResourceDef[] = [
  departmentsResource,
  employeesResource,
  employmentContractsResource,
  attendanceEventsResource,
  attendanceDaysResource,
];
