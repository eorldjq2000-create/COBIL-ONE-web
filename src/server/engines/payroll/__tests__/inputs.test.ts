import { describe, expect, it } from 'vitest';
import { calculatePayroll, type Component } from '../calc';
import { formula, runInput } from '../schema';

const employee = 'abcdefab-1234-4123-8123-abcdefabcdef';

describe('payroll input identity and line accounting', () => {
  it('canonicalizes UUIDs in employee selections, tax options and component formulas', () => {
    const snapshot = runInput.parse({
      employee_ids: [employee.toUpperCase()],
      tax_options: [{ employee_id: employee.toUpperCase(), options: {} }],
    });
    expect(snapshot.employee_ids).toEqual([employee]);
    expect(snapshot.tax_options[0].employee_id).toBe(employee);
    expect(formula.parse({ kind: 'FIXED', amount_krw: '1', employee_id: employee.toUpperCase() })
      .employee_id).toBe(employee);
  });

  it('rejects duplicate employees and tax options even when UUID casing differs', () => {
    expect(runInput.safeParse({ employee_ids: [employee, employee.toUpperCase()] }).success).toBe(false);
    expect(runInput.safeParse({ employee_ids: [employee], tax_options: [
      { employee_id: employee, options: {} },
      { employee_id: employee.toUpperCase(), options: {} },
    ] }).success).toBe(false);
  });

  it('does not label configured deductions as taxable earnings in the persisted basis', () => {
    const components: Component[] = [
      { id: 'base', code: 'BASE', component_type: 'EARNING', taxable: true,
        formula: { kind: 'FIXED', amount_krw: '1000' } },
      { id: 'deduction', code: 'LOAN', component_type: 'DEDUCTION', taxable: true,
        formula: { kind: 'FIXED', amount_krw: '100' } },
    ];
    const result = calculatePayroll({ components, profiles: [], attendance: [],
      payDate: '2026-02-28', tax: { dependents: 1, children: 0, rate: 100 } });
    expect(result).toMatchObject({ taxable: BigInt(1000), deductions: BigInt(100), net: BigInt(900) });
    expect(result.lines.find((line) => line.code === 'LOAN')?.basis)
      .toMatchObject({ taxable_krw: '0', non_taxable_krw: '0' });
  });
});
