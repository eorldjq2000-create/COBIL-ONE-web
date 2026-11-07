import { z } from 'zod';
import { date, integer, json, money, nonnegativeMoney, resource, text, timestamp, uuid }
  from './bank_budget_payroll_fields';

const insuranceProfile = z.object({
  employee_id: uuid,
  insurance_type: text,
  acquired_on: date.nullable().optional(),
  lost_on: date.nullable().optional(),
  monthly_compensation_krw: money.nullable().optional(),
  industrial_rate_ppm: integer.nullable().optional(),
}).strict();

export const insuranceResources = [
  resource('insurance_profile', insuranceProfile, {
    updateSchema: insuranceProfile.pick({ acquired_on: true,
      lost_on: true }).partial().strict(),
    initialStatus: 'ACTIVE',
    editableStatuses: ['ACTIVE'],
    listColumns: ['employee_id', 'insurance_type', 'acquired_on', 'lost_on',
      'monthly_compensation_krw', 'status'],
    filters: ['employee_id', 'status', 'acquired_on'],
  }),
  resource('insurance_event', z.object({
    insurance_profile_id: uuid,
    event_type: text,
    event_date: date,
    payload_snapshot: json,
  }).strict(), {
    hiddenColumns: ['payload_snapshot'],
    initialStatus: 'PENDING',
    transitions: { PENDING: ['REPORTED'], REPORTED: ['ACCEPTED', 'REJECTED'] },
    editableStatuses: ['PENDING'],
    listColumns: ['insurance_profile_id', 'event_type', 'event_date', 'status',
      'created_at', 'updated_at'],
    filters: ['insurance_profile_id', 'status', 'event_date'],
  }),
  resource('insurance_ledger', z.object({
    employee_id: uuid,
    insurance_type: text,
    period_month: date,
    employee_amount_krw: money,
    employer_amount_krw: money,
    adjustment_amount_krw: money.optional(),
    source_id: uuid,
    reversal_of_id: uuid.nullable().optional(),
  }).strict(), {
    readOnly: true,
    listColumns: ['employee_id', 'insurance_type', 'period_month',
      'employee_amount_krw', 'employer_amount_krw', 'adjustment_amount_krw',
      'source_id', 'reversal_of_id'],
    filters: ['employee_id', 'source_id', 'reversal_of_id', 'period_month'],
  }),
  resource('withholding_filing', z.object({
    period_month: date,
    input_snapshot: json,
    result_snapshot: json.optional(),
    total_paid_krw: nonnegativeMoney.optional(),
    income_tax_krw: nonnegativeMoney.optional(),
    local_tax_krw: nonnegativeMoney.optional(),
    filed_at: timestamp.nullable().optional(),
  }).strict(), {
    documentType: 'WHT',
    docDateColumn: 'period_month',
    hiddenColumns: ['input_snapshot', 'result_snapshot'],
    initialStatus: 'DRAFT',
    transitions: { DRAFT: ['VALIDATED'], VALIDATED: ['FILED'] },
    editableStatuses: ['DRAFT'],
    listColumns: ['document_no', 'period_month', 'status', 'filed_at',
      'created_at', 'updated_at'],
    filters: ['status', 'period_month'],
  }),
  resource('year_end_settlement', z.object({
    tax_year: integer,
    employee_id: uuid,
    input_snapshot: json,
    result_snapshot: json.nullable().optional(),
    settlement_amount_krw: money.nullable().optional(),
  }).strict(), {
    readOnly: true,
    hiddenColumns: ['input_snapshot', 'result_snapshot'],
    initialStatus: 'DRAFT',
    editableStatuses: ['DRAFT'],
    listColumns: ['tax_year', 'employee_id', 'settlement_amount_krw', 'status',
      'created_at', 'updated_at'],
    filters: ['employee_id', 'status'],
  }),
];
