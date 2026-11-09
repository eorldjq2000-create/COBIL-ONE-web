import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import type { RouteContext } from '@/server/http/types';
import { date } from '@/server/resources/domains/inventory_logistics_zod';

export const idSchema = z.string().uuid().transform(value => value.toLowerCase());
export const quantitySchema = z.union([
  z.string().regex(/^(0|[1-9]\d{0,13})(\.\d{1,6})?$/).refine(value => /[1-9]/.test(value)),
  z.number().int().positive().max(99999999999999),
]).transform(String);
const versionSchema = z.union([
  z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  z.string().regex(/^[1-9]\d{0,18}$/).refine(value => BigInt(value) <= BigInt('9223372036854775807')),
]).transform(String);
const reasonSchema = z.string().trim().min(1).max(500);
const lineSchema = z.object({
  sales_order_line_id: idSchema,
  quantity: quantitySchema,
  reservation_id: idSchema.optional(),
  lot_id: idSchema.optional(),
  serial_id: idSchema.optional(),
}).strict();
const linesSchema = z.array(lineSchema).min(1).max(200).superRefine((lines, ctx) => {
  const ids = new Set<string>();
  for (const line of lines) {
    if (ids.has(line.sales_order_line_id)) ctx.addIssue({ code: 'custom', message: 'Duplicate order line' });
    ids.add(line.sales_order_line_id);
  }
  const reservations = lines.flatMap(line => line.reservation_id ? [line.reservation_id] : []);
  if (new Set(reservations).size !== reservations.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate reservation' });
  }
});

export const createShipmentSchema = z.object({
  sales_order_id: idSchema,
  from_location_id: idSchema,
  carrier_id: idSchema.optional(),
  tracking_no: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/).optional(),
  lines: linesSchema.optional(),
}).strict();
export type CreateShipmentInput = z.infer<typeof createShipmentSchema>;
export const pickingSchema = z.object({ sales_order_id: idSchema, from_location_id: idSchema }).strict();
export const instructSchema = z.object({ row_version: versionSchema, lines: linesSchema }).strict();
export const confirmSchema = instructSchema;
export const cancelSchema = z.object({ row_version: versionSchema, reason: reasonSchema }).strict();
export const dispatchSchema = z.object({
  driver_id: idSchema, vehicle_id: idSchema, dispatch_date: date(),
  shipment_ids: z.array(idSchema).min(1).max(200).refine(ids => new Set(ids).size === ids.length),
  file_ids: z.array(idSchema).max(20).refine(ids => new Set(ids).size === ids.length).optional(),
}).strict();
export const releaseSchema = z.object({ row_version: versionSchema }).strict();
export const driverCompleteSchema = z.object({ action: z.literal('DELIVERED'), file_id: idSchema }).strict();
export const parcelSchema = z.object({ shipment_id: idSchema, contract_id: idSchema }).strict();
export const retrySchema = z.object({ row_version: versionSchema }).strict();
export const freightCloseSchema = z.object({ row_version: versionSchema }).strict();
export const overviewSchema = z.object({ starts_on: date(), ends_on: date() }).strict()
  .refine(input => input.starts_on <= input.ends_on, { message: 'Invalid period' })
  .refine(input => Date.parse(input.ends_on) - Date.parse(input.starts_on) <= 366 * 86400000,
    { message: 'Period exceeds one year' });

export function requirePathId(value: string): string {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) throw new HttpError(400, 'VALIDATION_ERROR', '입력값 검증에 실패했습니다');
  return parsed.data;
}

export function requireSingleQuery(req: Request): void {
  const params = new URL(req.url).searchParams;
  const names = [...params.keys()];
  if (names.length !== new Set(names).size) {
    throw new HttpError(400, 'VALIDATION_ERROR', '입력값 검증에 실패했습니다');
  }
}

export function requireScope(ctx: Pick<RouteContext, 'companyId' | 'branchId'>): void {
  requirePathId(ctx.companyId);
  if (ctx.branchId !== null && ctx.branchId !== undefined) requirePathId(ctx.branchId);
}

export function dependencyBlocked(code: string): never {
  throw new HttpError(503, code, '필수 서버 계약이 아직 연결되지 않았습니다');
}
