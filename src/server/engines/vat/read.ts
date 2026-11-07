import { z } from 'zod';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { calculateVat, serializeVat, type VatInput } from './calc';
import { requireCompanyScope } from './scope';
import type { ListVatSchema } from './schema';

const headerColumns = `id, document_no, tax_unit_id, period_start::text, period_end::text,
  status, calculation_version, input_snapshot_at, source_count, sales_supply_krw,
  sales_tax_krw, purchase_supply_krw, purchase_tax_krw, deductible_tax_krw, payable_tax_krw`;

export async function listVat(ctx: RouteContext<z.infer<typeof ListVatSchema>>) {
  requireCompanyScope(ctx);
  const { input } = ctx;
  const result = await ctx.client.query(
    `SELECT ${headerColumns} FROM app.vat_return WHERE company_id=$1 AND tax_unit_id=$2
      AND period_start=$3::date AND period_end=$4::date AND calculation_version IS NOT NULL
     ORDER BY calculation_version DESC LIMIT 100`,
    [ctx.companyId, input.tax_unit_id, input.period_start, input.period_end]);
  return { rows: result.rows };
}

export async function getVat(ctx: RouteContext<unknown>) {
  requireCompanyScope(ctx);
  if (!z.string().uuid().safeParse(ctx.params.id).success) {
    throw new HttpError(400, 'VALIDATION_ERROR', '신고 식별자가 올바르지 않습니다');
  }
  const result = await ctx.client.query(
    `SELECT ${headerColumns} FROM app.vat_return WHERE company_id=$1 AND id=$2
      AND calculation_version IS NOT NULL`, [ctx.companyId, ctx.params.id]);
  if (!result.rowCount) throw new HttpError(404, 'NOT_FOUND', '부가세 신고를 찾을 수 없습니다');
  const sources = await ctx.client.query<VatInput>(
    `SELECT source_id AS id, vat_direction AS direction, vat_tax_type AS "taxType",
      vat_deductible AS deductible, tax_code_id AS "taxCodeId",
      supply_amount_krw::text AS "supplyAmount", tax_amount_krw::text AS "taxAmount"
     FROM app.vat_return_line WHERE company_id=$1 AND vat_return_id=$2 ORDER BY id`,
    [ctx.companyId, ctx.params.id]);
  const { summary, groups, lines } = calculateVat(sources.rows);
  return serializeVat({ ...result.rows[0], summary, groups, lines });
}
