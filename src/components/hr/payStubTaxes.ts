import { PayrollSettings } from '../PayrollSettingsModal';

export function updateCalculatedTaxes(
  vals: {
    baseSalary: number;
    bonus: number;
    meals: number;
    carAllowance: number;
    childAllowance: number;
    tenureAllowance: number;
    otherAllowance: number;
    [key: string]: any;
  },
  settings: PayrollSettings
) {
  const taxable =
    vals.baseSalary +
    vals.bonus +
    vals.meals +
    vals.carAllowance +
    vals.childAllowance +
    vals.tenureAllowance +
    vals.otherAllowance;
  const pension = Math.floor((taxable * (settings.nationalPension / 100)) / 10) * 10;
  const health = Math.floor((taxable * (settings.healthInsurance / 100)) / 10) * 10;
  const longTermCare = Math.floor((health * (settings.longTermCare / 100)) / 10) * 10;
  const employment = Math.floor((taxable * (settings.employmentInsurance / 100)) / 10) * 10;
  const incomeTax = Math.floor((taxable * (settings.incomeTaxRate / 100)) / 10) * 10;
  const localTax = Math.floor((incomeTax * (settings.localTaxRate / 100)) / 10) * 10;

  return {
    ...vals,
    pension,
    health,
    longTermCare,
    employment,
    incomeTax,
    localTax,
  };
}
