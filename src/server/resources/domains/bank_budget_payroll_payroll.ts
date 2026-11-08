import { z } from 'zod';
import { date, json, money, nonnegativeMoney, resource, text, uuid }
  from './bank_budget_payroll_fields';

const payComponent = z.object({
  code: text,
  name: text,
  component_type: z.enum(['EARNING', 'DEDUCTION']),
  taxable: z.boolean(),
  formula: json,
  valid_from: date,
  valid_to: date.nullable().optional(),
}).strict();

export const payrollResources = [
  resource('pay_component', payComponent, {
    updateSchema: payComponent.pick({ name: true, taxable: true,
      formula: true, valid_to: true }).partial().strict(),
    listColumns: ['code', 'name', 'component_type', 'taxable', 'valid_from', 'valid_to'],
    filters: ['valid_from'],
  }),
  resource('payroll_run', z.object({
    period_start: date,
    period_end: date,
    formula_version: text,
    input_snapshot: json,
  }).strict(), {
    updateSchema: z.object({ formula_version: text }).partial().strict(),
    documentType: 'PAY',
    docDateColumn: 'period_start',
    requireMfa: true,
    hiddenColumns: ['input_snapshot'],
    initialStatus: 'DRAFT',
    transitions: {
      DRAFT: ['CALCULATED'], CALCULATED: ['REVIEWED'],
      REVIEWED: ['FINALIZED'], FINALIZED: ['PAID'],
    },
    editableStatuses: ['DRAFT'],
    listColumns: ['document_no', 'period_start', 'period_end', 'formula_version',
      'status', 'created_at'],
    filters: ['status', 'period_start'],
  }),
  resource('payroll_result', z.object({
    payroll_run_id: uuid,
    employee_id: uuid,
    attribution_month: date,
    payment_date: date.nullable().optional(),
    taxable_total_krw: nonnegativeMoney.optional(),
    non_taxable_total_krw: nonnegativeMoney.optional(),
    gross_amount_krw: money,
    deduction_amount_krw: money,
    net_amount_krw: money,
    calculation_snapshot: json,
  }).strict(), {
    readOnly: true,
    requireMfa: true,
    hiddenColumns: ['encrypted_bank_account', 'calculation_snapshot'],
    listColumns: ['payroll_run_id', 'employee_id', 'attribution_month', 'payment_date',
      'taxable_total_krw', 'non_taxable_total_krw', 'gross_amount_krw',
      'deduction_amount_krw', 'net_amount_krw'],
    filters: ['payroll_run_id', 'employee_id', 'attribution_month'],
  }),
  resource('payroll_result_line', z.object({
    payroll_result_id: uuid,
    pay_component_id: uuid.nullable().optional(),
    line_kind: text.optional(),
    amount_krw: money,
    basis_snapshot: json,
  }).strict(), {
    readOnly: true,
    requireMfa: true,
    hiddenColumns: ['basis_snapshot'],
    listColumns: ['payroll_result_id', 'pay_component_id', 'amount_krw',
      'created_at', 'updated_at', 'created_by'],
    filters: ['payroll_result_id', 'pay_component_id'],
  }),
];
