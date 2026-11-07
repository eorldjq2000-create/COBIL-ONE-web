import { z } from 'zod';

const periodEnds: Record<string, readonly string[]> = {
  '01-01': ['03-31', '06-30'], '04-01': ['06-30'],
  '07-01': ['09-30', '12-31'], '10-01': ['12-31'],
};

const fields = {
  tax_unit_id: z.string().uuid(),
  period_start: z.iso.date(),
  period_end: z.iso.date(),
};

function validPeriod(input: { period_start: string; period_end: string }) {
  const year = input.period_start.slice(0, 4);
  return year >= '1900' && year === input.period_end.slice(0, 4) &&
    !!periodEnds[input.period_start.slice(5)]?.includes(input.period_end.slice(5));
}

export const RunVatSchema = z.object({
  ...fields, expected_version: z.number().int().min(0).max(2147483646).default(0),
}).strict().refine(validPeriod);

export const ListVatSchema = z.object(fields).strict().refine(validPeriod);
export type RunVatInput = z.infer<typeof RunVatSchema>;
