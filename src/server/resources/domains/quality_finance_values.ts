import { z } from 'zod';

export const uuid = z.string().uuid();
export const text = z.string().trim().max(1000);
export const requiredText = text.min(1);
export const date = z.iso.date();
export const timestamp = z.iso.datetime({ offset: true });
export const integer = z.number().int().min(-2147483648).max(2147483647);
export const money = z.string().regex(/^-?\d{1,18}$/);
export const nonnegativeMoney = z.string().regex(/^\d{1,18}$/);
export const positiveMoney = nonnegativeMoney.refine((value) => BigInt(value) > BigInt(0));
export const json = z.record(z.string(), z.unknown());
export const currency = z.string().trim().length(3);

export function decimal(precision: number, scale: number) {
  return z.string().regex(
    new RegExp(`^-?\\d{1,${precision - scale}}(?:\\.\\d{1,${scale}})?$`)
  );
}
