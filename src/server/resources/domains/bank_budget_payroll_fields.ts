import { z } from 'zod';
import type { ResourceDef } from '../types';

export const uuid = z.string().uuid();
export const text = z.string().trim().min(1).max(1000);
export const date = z.string().date();
export const timestamp = z.string().datetime({ offset: true });
export const integer = z.number().int().min(-2147483648).max(2147483647);
export const positiveInteger = integer.positive();
export const money = z.string().regex(/^-?\d{1,18}$/);
export const nonnegativeMoney = z.string().regex(/^\d{1,18}$/);
export const positiveMoney = nonnegativeMoney.refine((value) => BigInt(value) > BigInt(0));
export const json = z.record(z.string(), z.unknown());

export function resource(
  table: string,
  createSchema: ResourceDef['createSchema'],
  options: Omit<ResourceDef, 'name' | 'table' | 'resourceType' | 'createSchema'>
): ResourceDef {
  return {
    name: `${table.replaceAll('_', '-')}s`,
    table,
    resourceType: table,
    createSchema,
    cancellable: !options.readOnly,
    ...options,
  };
}
