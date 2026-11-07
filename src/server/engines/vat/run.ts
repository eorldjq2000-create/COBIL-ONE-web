import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { calculateVat, serializeVat } from './calc';
import { requireCompanyScope, vatConflict } from './scope';
import type { RunVatInput } from './schema';
import { readVatSources } from './sources';

export async function runVat(ctx: RouteContext<RunVatInput>) {
  requireCompanyScope(ctx);
  const { client, companyId, input } = ctx;
  const args = [companyId, input.tax_unit_id, input.period_start, input.period_end];
  const lock = await client.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked',
    [`vat:${companyId}:${input.tax_unit_id}`]);
  if (!lock.rows[0].locked) vatConflict('VAT_RUN_IN_PROGRESS');
  // Block source phantoms and closing insertions for the entire snapshot transaction.
  await client.query('LOCK TABLE app.tax_invoice, app.module_closing_lock IN SHARE MODE');
  const unit = await client.query(
    `SELECT id FROM app.tax_unit WHERE company_id=$1 AND id=$2 AND status='ACTIVE' FOR UPDATE`, args.slice(0, 2));
  if (!unit.rowCount) throw new HttpError(404, 'NOT_FOUND', '사업장을 찾을 수 없습니다');
  const previous = await client.query<{ calculation_version: number | null; status: string; exact: boolean }>(
    `SELECT calculation_version, status, (period_start=$3::date AND period_end=$4::date) AS exact
     FROM app.vat_return WHERE company_id=$1 AND tax_unit_id=$2
       AND period_start<=$4::date AND period_end>=$3::date ORDER BY id FOR UPDATE`, args);
  if (previous.rows.some((row) => row.status !== 'DRAFT')) vatConflict('VAT_RETURN_FROZEN');
  const version = Math.max(0, ...previous.rows.filter((row) => row.exact).map((row) => row.calculation_version ?? 0));
  if (version !== input.expected_version) vatConflict('VAT_VERSION_CONFLICT');
  const closed = await client.query(
    `SELECT 1 FROM app.module_closing_lock WHERE company_id=$1 AND is_locked AND cancelled_at IS NULL
       AND module_type IN ('SALES','PURCHASE','ACCOUNTING')
       AND lock_year_month<=$2::date AND (lock_year_month+interval '1 month')::date>$3::date LIMIT 1`,
    [companyId, input.period_end, input.period_start]);
  if (closed.rowCount) vatConflict('VAT_PERIOD_CLOSED');
  const sources = await readVatSources(client, companyId, input);
  let calculation: ReturnType<typeof calculateVat>;
  try { calculation = calculateVat(sources); }
  catch { return vatConflict('VAT_SOURCE_INVALID'); }
  const { summary, lines, groups } = calculation;
  const number = await client.query<{ no: string }>(
    `SELECT app.next_document_no('VAT',$1,$2::date) AS no`, [input.tax_unit_id, input.period_end]);
  const head = await client.query<{ id: string }>(
    `INSERT INTO app.vat_return
      (company_id,tax_unit_id,document_no,period_start,period_end,input_snapshot_at,calculation_version,
       engine_request_id,sales_supply_krw,sales_tax_krw,purchase_supply_krw,purchase_tax_krw,
       deductible_tax_krw,payable_tax_krw,source_count)
     VALUES ($1,$2,$3,$4,$5,clock_timestamp(),$6,app.current_request_id(),$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [companyId, input.tax_unit_id, number.rows[0].no, input.period_start, input.period_end, version + 1,
      String(summary.salesSupply), String(summary.salesVat), String(summary.purchaseSupply),
      String(summary.purchaseVat), String(summary.deductibleVat), String(summary.netVatPayable), lines.length]);
  let written = 0;
  for (const line of lines) {
    const result = await client.query(
      `INSERT INTO app.vat_return_line
       (company_id,tax_unit_id,vat_return_id,tax_code_id,source_type,source_id,supply_amount_krw,
        tax_amount_krw,vat_direction,vat_tax_type,vat_deductible,deductible_tax_krw)
       VALUES ($1,$2,$3,$4,'tax_invoice',$5,$6,$7,$8,$9,$10,$11)`,
      [companyId, input.tax_unit_id, head.rows[0].id, line.taxCodeId, line.id,
        String(line.supplyAmount), String(line.taxAmount), line.direction, line.taxType,
        line.deductible, String(line.deductibleTax)]);
    written += result.rowCount ?? 0;
  }
  return serializeVat({ id: head.rows[0].id, document_no: number.rows[0].no, version: version + 1,
    written: { headers: head.rowCount, lines: written }, summary, groups });
}
