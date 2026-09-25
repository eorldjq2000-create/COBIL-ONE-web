import { PayrollSettings } from '../PayrollSettingsModal';
import { getStatutoryRates } from '@/lib/payroll/statutoryRates';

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
  settings: PayrollSettings,
  payDate?: Date | string
) {
  const taxable =
    vals.baseSalary +
    vals.bonus +
    vals.meals +
    vals.carAllowance +
    vals.childAllowance +
    vals.tenureAllowance +
    vals.otherAllowance;
  const rates = getStatutoryRates(payDate || new Date());
  const pensionRate =
    settings?.nationalPension !== undefined && settings?.nationalPension !== null
      ? settings.nationalPension
      : rates.pensionRate * 100;
  const healthRate =
    settings?.healthInsurance !== undefined && settings?.healthInsurance !== null
      ? settings.healthInsurance
      : rates.healthRate * 100;
  const longTermCareRate =
    settings?.longTermCare !== undefined && settings?.longTermCare !== null
      ? settings.longTermCare
      : rates.longTermCareRate * 100;
  const employmentRate =
    settings?.employmentInsurance !== undefined && settings?.employmentInsurance !== null
      ? settings.employmentInsurance
      : rates.employmentRate * 100;

  const pension = Math.floor((taxable * (pensionRate / 100)) / 10) * 10;
  const health = Math.floor((taxable * (healthRate / 100)) / 10) * 10;
  const longTermCare = Math.floor((health * (longTermCareRate / 100)) / 10) * 10;
  const employment = Math.floor((taxable * (employmentRate / 100)) / 10) * 10;
  const incomeTax = Math.floor((taxable * ((settings?.incomeTaxRate || 3.0) / 100)) / 10) * 10;
  const localTax = Math.floor((incomeTax * ((settings?.localTaxRate || 10.0) / 100)) / 10) * 10;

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
