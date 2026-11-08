import { z } from 'zod';
import { date, integer, money, nonnegativeMoney, resource, text, uuid }
  from './bank_budget_payroll_fields';

const budget = z.object({
  version_no: text,
  fiscal_year_id: uuid,
  control_mode: z.enum(['NONE', 'WARN', 'BLOCK']).optional(),
}).strict();

const cashFlowPlan = z.object({
  version_no: text,
  horizon_start: date,
  horizon_end: date,
}).strict();

const cashFlowItem = z.object({
  cash_flow_plan_id: uuid,
  flow_date: date,
  direction: z.enum(['IN', 'OUT']),
  certainty: z.enum(['ACTUAL', 'COMMITTED', 'FORECAST']),
  amount_krw: nonnegativeMoney,
  source_type: text.nullable().optional(),
  source_id: uuid.nullable().optional(),
}).strict();

export const budgetResources = [
  resource('budget', budget, {
    readOnly: true,
    updateSchema: budget.pick({ control_mode: true }).partial().strict(),
    documentType: 'BUD',
    initialStatus: 'DRAFT',
    transitions: {
      DRAFT: ['SUBMITTED'], SUBMITTED: ['APPROVED'],
      APPROVED: ['ACTIVE'], ACTIVE: ['CLOSED'],
    },
    editableStatuses: ['DRAFT'],
    listColumns: ['document_no', 'version_no', 'fiscal_year_id', 'control_mode',
      'status', 'created_at'],
    filters: ['fiscal_year_id', 'status'],
  }),
  resource('budget_line', z.object({
    budget_id: uuid,
    account_id: uuid,
    dimension_id: uuid.nullable().optional(),
    period_no: integer,
    amount_krw: nonnegativeMoney,
  }).strict(), {
    readOnly: true,
    listColumns: ['budget_id', 'account_id', 'dimension_id', 'period_no',
      'amount_krw', 'created_at'],
    filters: ['budget_id', 'account_id', 'dimension_id'],
  }),
  resource('budget_commitment', z.object({
    budget_line_id: uuid,
    source_type: text,
    source_id: uuid,
    committed_amount_krw: money,
    actual_amount_krw: money.optional(),
  }).strict(), {
    readOnly: true,
    initialStatus: 'OPEN',
    editableStatuses: ['OPEN'],
    listColumns: ['budget_line_id', 'source_type', 'source_id',
      'committed_amount_krw', 'actual_amount_krw', 'status'],
    filters: ['budget_line_id', 'source_id', 'status'],
  }),
  resource('cash_flow_plan', cashFlowPlan, {
    updateSchema: cashFlowPlan.omit({ version_no: true }).partial().strict(),
    initialStatus: 'DRAFT',
    editableStatuses: ['DRAFT'],
    listColumns: ['version_no', 'horizon_start', 'horizon_end', 'status',
      'created_at', 'updated_at'],
    filters: ['status', 'horizon_start'],
  }),
  resource('cash_flow_item', cashFlowItem, {
    updateSchema: cashFlowItem.pick({ flow_date: true, direction: true,
      certainty: true, source_type: true }).partial().strict(),
    listColumns: ['cash_flow_plan_id', 'flow_date', 'direction', 'certainty',
      'amount_krw', 'source_type', 'source_id'],
    filters: ['cash_flow_plan_id', 'source_id', 'flow_date'],
  }),
];
