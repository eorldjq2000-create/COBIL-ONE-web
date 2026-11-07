import data from './tables/incomeTax2026.json';
import { checked, invalidInput, taxOptions, TaxOptions, validateDate, ZERO } from './schema';

// Source: src/lib/payroll/incomeTax.ts:33-35, 67-121.
// Data copied unchanged from src/lib/payroll/incomeTaxTable.2024-02-29.json (2026 legacy table).
const BASE = ['1507400', '1431570', '1200840', '1170840', '1140840', '1110840',
  '1080840', '1050840', '1020840', '990840', '960840'].map(BigInt);
const SCALE = BigInt(10000);
const TEN = BigInt(10);
const rows = (data.rows as [number, number, number[]][]).map(([from, to, amounts]) => ({
  from: BigInt(from), to: BigInt(to), amounts: amounts.map(BigInt),
}));
const positive = (amount: bigint) => amount > ZERO ? amount : ZERO;

function familyTax(amounts: bigint[], dependents: number): bigint {
  if (dependents <= 11) return amounts[dependents - 1];
  return positive(amounts[10] - (amounts[9] - amounts[10]) * BigInt(dependents - 11));
}

export function calculateIncomeTax(pay: bigint, date: string, options: TaxOptions) {
  checked(pay);
  validateDate(date);
  if (!taxOptions.safeParse(options).success) invalidInput();
  const { dependents, children, rate } = options;
  let base = ZERO;
  const familyBase = familyTax(BASE, dependents);
  if (pay <= BigInt(10000000)) {
    const thousand = pay / BigInt(1000);
    const row = rows.find((item) => thousand >= item.from && thousand < item.to);
    base = (pay === BigInt(10000000) ? familyBase
      : row ? familyTax(row.amounts, dependents) : ZERO) * SCALE;
  } else {
    base = familyBase * SCALE;
    if (pay <= BigInt(14000000)) base += (pay - BigInt(10000000)) * BigInt(3430) + BigInt(25000) * SCALE;
    else if (pay <= BigInt(28000000)) base += BigInt(1397000) * SCALE + (pay - BigInt(14000000)) * BigInt(3724);
    else if (pay <= BigInt(30000000)) base += BigInt(6610600) * SCALE + (pay - BigInt(28000000)) * BigInt(3920);
    else if (pay <= BigInt(45000000)) base += BigInt(7394600) * SCALE + (pay - BigInt(30000000)) * BigInt(4000);
    else if (pay <= BigInt(87000000)) base += BigInt(13394600) * SCALE + (pay - BigInt(45000000)) * BigInt(4200);
    else base += BigInt(31034600) * SCALE + (pay - BigInt(87000000)) * BigInt(4500);
  }
  const afterMarch = date >= '2026-03-01';
  let child = ZERO;
  if (children === 1) child = BigInt(afterMarch ? 20830 : 12500);
  if (children >= 2) child = BigInt(afterMarch ? 45830 : 29160)
    + BigInt(afterMarch ? 33330 : 25000) * BigInt(children - 2);
  const incomeTax = checked(positive(base - child * SCALE) * BigInt(rate) / BigInt(100) / SCALE / TEN * TEN);
  const localTax = incomeTax / BigInt(100) * TEN;
  return { incomeTax, localTax };
}
