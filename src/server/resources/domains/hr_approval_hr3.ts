import { z } from 'zod';
import type { ResourceDef } from '../types';
import { f, nullable, withDefault, noCreate } from './hr_approval_fields';

// 인사 3/3: 법정교육·사직·퇴직금 (도메인 지도 21절)

const educationCreate = z
  .object({
    code: f.rtext(50),
    name: f.rtext(200),
    category: f.rtext(100),
    legal_frequency_months: withDefault(f.int(1)),
    target_audience: withDefault(f.rtext(100)),
  })
  .strict();

export const statutoryEducationsResource: ResourceDef = {
  name: 'statutory-educations',
  table: 'statutory_education',
  resourceType: 'statutory_education',
  createSchema: educationCreate,
  updateSchema: educationCreate.omit({ code: true }).partial().strict(),
  listColumns: [
    'code',
    'name',
    'category',
    'legal_frequency_months',
    'target_audience',
  ],
  filters: ['code', 'status', 'category'],
  cancellable: true,
};

const registrationCreate = z
  .object({
    education_id: f.uuid(),
    employee_id: f.uuid(),
    registered_at: withDefault(f.ts()),
    notes: nullable(f.text()),
  })
  .strict();

// approved_by 는 승인자 신원이라 클라이언트 입력을 받지 않는다(서버 공급 값만 신뢰).
export const educationRegistrationsResource: ResourceDef = {
  name: 'education-registrations',
  table: 'education_registration',
  resourceType: 'education_registration',
  createSchema: registrationCreate,
  updateSchema: registrationCreate
    .pick({ registered_at: true, notes: true })
    .partial()
    .strict(),
  listColumns: [
    'education_id',
    'employee_id',
    'registered_at',
    'approved_by',
    'notes',
  ],
  filters: ['education_id', 'employee_id', 'status'],
  initialStatus: 'APPLIED',
  transitions: {
    APPLIED: ['APPROVED', 'REJECTED', 'CANCELLED'],
  },
  editableStatuses: ['APPLIED'],
  cancellable: true,
};

// 수료 이력은 신청(education_registration)과 분리된 이력 성격이라 읽기 전용.
export const educationRecordsResource: ResourceDef = {
  name: 'education-records',
  table: 'education_record',
  resourceType: 'education_record',
  readOnly: true,
  createSchema: noCreate,
  listColumns: [
    'education_id',
    'employee_id',
    'registration_id',
    'completed_on',
    'expires_on',
    'institution',
  ],
  filters: ['education_id', 'employee_id', 'status', 'completed_on'],
  cancellable: false,
};

const resignationCreate = z
  .object({
    employee_id: f.uuid(),
    requested_on: f.date(),
    expected_last_day: f.date(),
    actual_last_day: nullable(f.date()),
    reason: nullable(f.text()),
  })
  .strict();

export const resignationsResource: ResourceDef = {
  name: 'resignations',
  table: 'resignation',
  resourceType: 'resignation',
  requireMfa: true,
  createSchema: resignationCreate,
  updateSchema: resignationCreate
    .omit({ employee_id: true })
    .partial()
    .strict(),
  listColumns: [
    'document_no',
    'employee_id',
    'requested_on',
    'expected_last_day',
    'actual_last_day',
    'reason',
  ],
  filters: ['employee_id', 'status', 'requested_on'],
  documentType: 'RS',
  docDateColumn: 'requested_on',
  initialStatus: 'REQUESTED',
  transitions: {
    REQUESTED: ['APPROVED'],
    APPROVED: ['COMPLETED'],
  },
  editableStatuses: ['REQUESTED'],
  cancellable: true,
};

// 퇴직금 정산: 사직(resignation, APPROVED 포함) 하위 행이고 금액은 계산 엔진(다음 묶음)이
// 확정하므로 읽기 전용. 급여 계열이라 resourceType 을 payroll_* 로 분리해 일반 HR 권한과 섞지 않는다.
export const severancePaysResource: ResourceDef = {
  name: 'severance-pays',
  table: 'severance_pay',
  resourceType: 'payroll_severance_pay',
  readOnly: true,
  requireMfa: true,
  hiddenColumns: ['calculation_base_json'],
  createSchema: noCreate,
  listColumns: [
    'resignation_id',
    'employee_id',
    'service_days',
    'severance_amount_krw',
    'net_severance_krw',
    'payment_date',
  ],
  filters: ['resignation_id', 'employee_id', 'status'],
  initialStatus: 'DRAFT',
  transitions: {
    DRAFT: ['CALCULATED'],
    CALCULATED: ['APPROVED'],
    APPROVED: ['PAID'],
  },
  cancellable: false,
};

// 채용 문서 내려받기 감사는 추가 전용 원장이므로 읽기 전용 자원으로 등록한다.
export const downloadLogsResource: ResourceDef = {
  name: 'download-logs',
  table: 'download_log',
  resourceType: 'download_log',
  readOnly: true,
  createSchema: noCreate,
  listColumns: ['applicant_id', 'downloaded_by', 'downloaded_at'],
  filters: ['applicant_id', 'downloaded_by'],
  cancellable: false,
};

export const hrEducationExitResources: ResourceDef[] = [
  statutoryEducationsResource,
  educationRegistrationsResource,
  educationRecordsResource,
  resignationsResource,
  severancePaysResource,
  downloadLogsResource,
];
