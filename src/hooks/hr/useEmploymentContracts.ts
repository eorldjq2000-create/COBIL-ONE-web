'use client';

import { z } from 'zod';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { employeeSchema, row, useHrRows } from './useHrRows';

export const contractSchema = z.object({ ...row, employee_id: z.uuid(), starts_on: z.string(),
  ends_on: z.string().nullable(), contract_type: z.string() });
export type EmploymentContract = z.infer<typeof contractSchema>;
const createSchema = z.object({ employee_id: z.uuid(), starts_on: z.iso.date(),
  ends_on: z.iso.date().nullable(), contract_type: z.string().trim().min(1).max(100) }).strict()
  .refine(value => value.ends_on === null || value.ends_on >= value.starts_on);

export function useEmploymentContracts() {
  const query = useHrRows('employment-contracts', contractSchema);
  const employees = useHrRows('employees', employeeSchema);
  const mutation = useV2Mutation('employment-contracts', query.context);
  const createContract = async (input: z.input<typeof createSchema>) => {
    if (!query.context.enabled) throw new Error('회사·지점을 선택하세요.');
    await mutation.mutate(createSchema.parse(input));
    await query.refetch();
    return true;
  };
  return { contracts: query.data ?? [], employees: employees.data ?? [],
    loading: query.loading || employees.loading, error: query.error || employees.error,
    saving: mutation.loading, refresh: query.refetch, createContract };
}
