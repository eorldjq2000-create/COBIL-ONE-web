import type { ResourceDef } from '../types';
import { bankResources } from './bank_budget_payroll_bank';
import { budgetResources } from './bank_budget_payroll_budget';
import { expenseResources } from './bank_budget_payroll_expense';
import { payrollResources } from './bank_budget_payroll_payroll';
import { insuranceResources } from './bank_budget_payroll_insurance';

export const bankbudgetpayrollResources: ResourceDef[] = [
  ...bankResources,
  ...budgetResources,
  ...expenseResources,
  ...payrollResources,
  ...insuranceResources,
];
