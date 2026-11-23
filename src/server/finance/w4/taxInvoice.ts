import { z } from 'zod';
import { calculateTaxAmount } from '@/server/finance/tax';
import { date, financeRecord, financeScope, money, permission, reject, text, uuid, version,
  type FinanceContext } from './schema';
import { assertOpenDate, lockFinancePeriods } from './period';
import { resolveTaxUnit, resolveInvoicePartiesAndCode } from './taxDefaults';

const taxLine = z.object({ description: text, quantity: z.string().regex(/^[1-9]\d{0,13}(\.\d{1,6})?$/),
  unit_price_krw: money }).strict();
export const taxInvoiceSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('SAVE'), issue_date: date, supplier_party_id: uuid.optional(),
    customer_party_id: uuid.optional(), counterparty_name: text.optional(),
    tax_code_id: uuid.optional(), vat_direction: z.enum(['SALES','PURCHASE']),
    vat_tax_type: z.enum(['TAXABLE','ZERO_RATE','EXEMPT']), lines: z.array(taxLine).min(1).max(500),
    original_invoice_id: uuid.optional(), modification_reason: text.optional() }).strict()
    .refine(input => Boolean(input.original_invoice_id) === Boolean(input.modification_reason)),
  z.object({ action: z.literal('ISSUE'), invoice_id: uuid, row_version: version,
    provider: z.literal('POPBILL') }).strict(),
  z.object({ action: z.literal('CANCEL'), invoice_id: uuid, row_version: version, reason: text }).strict(),
  z.object({ action: z.literal('STATUS'), invoice_id: uuid }).strict(),
]);
export const taxInvoiceReadSchema = z.object({ invoice_id: uuid }).strict();

export async function readInvoice(ctx: FinanceContext, id: string) {
  const invoice = await financeRecord(ctx, 'tax_invoice', id, `document_no,issue_date::text,
    supplier_party_id,customer_party_id,supply_amount_krw::text,tax_amount_krw::text,
    status,original_invoice_id,vat_direction,vat_tax_type,vat_deductible,vat_tax_code_id`);
  await permission(ctx, 'read', 'tax_invoice', invoice.branch_id);
  const lines = await ctx.client.query(`SELECT id,line_no,description,quantity::text,unit_price_krw::text,
    supply_amount_krw::text,tax_amount_krw::text,tax_code_id FROM app.tax_invoice_line
    WHERE company_id=$1 AND tax_invoice_id=$2 AND cancelled_at IS NULL ORDER BY line_no`, [ctx.companyId, id]);
  const attempts = await ctx.client.query(`SELECT id,attempt_no,provider,requested_at,completed_at,status
    FROM app.tax_transmission_attempt WHERE company_id=$1 AND tax_invoice_id=$2
      AND cancelled_at IS NULL ORDER BY attempt_no`, [ctx.companyId, id]);
  return { ...invoice, lines: lines.rows, attempts: attempts.rows };
}

export async function manageInvoice(ctx: FinanceContext, input: z.infer<typeof taxInvoiceSchema>) {
  if (input.action === 'STATUS') return readInvoice(ctx, input.invoice_id);
  await lockFinancePeriods(ctx.client);
  if (input.action !== 'SAVE') {
    const invoice = await readInvoice(ctx, input.invoice_id);
    await permission(ctx, input.action === 'ISSUE' ? 'approve' : 'cancel', 'tax_invoice', invoice.branch_id);
    if (invoice.row_version !== input.row_version) reject('STALE_VERSION');
    await assertOpenDate(ctx.client, ctx.companyId, invoice.issue_date, invoice.branch_id);
    if (input.action === 'ISSUE') reject('TAX_PROVIDER_EXECUTOR_NOT_CONNECTED', 503);
    if (invoice.status !== 'DRAFT') reject('TAX_CANCELLATION_EXECUTOR_NOT_CONNECTED', 503);
    await ctx.client.query(`UPDATE app.tax_invoice SET status='CANCELLED',updated_by=$3
      WHERE company_id=$1 AND id=$2`, [ctx.companyId, invoice.id, ctx.memberId]);
    return readInvoice(ctx, invoice.id);
  }
  await permission(ctx, 'create', 'tax_invoice');
  const scope = await resolveTaxUnit(ctx, await financeScope(ctx));
  const { supplierId, customerId, taxCodeId } = await resolveInvoicePartiesAndCode(ctx, scope.branch, input);
  await assertOpenDate(ctx.client, ctx.companyId, input.issue_date, scope.branch);
  const parties = await ctx.client.query(`SELECT id FROM app.party WHERE company_id=$1 AND id=ANY($2::uuid[])
    AND status='ACTIVE' AND cancelled_at IS NULL AND (branch_id IS NULL OR branch_id=$3)
    ORDER BY id FOR SHARE`, [ctx.companyId, [supplierId, customerId], scope.branch]);
  if (parties.rowCount !== 2) reject('INVALID_TAX_PARTIES', 400);
  const codes = await ctx.client.query(`SELECT rate::text,deductible FROM app.tax_code
    WHERE company_id=$1 AND id=$2 AND valid_from<=$3 AND (valid_to IS NULL OR valid_to>=$3)
    AND (branch_id IS NULL OR branch_id=$4) FOR SHARE`,
  [ctx.companyId, taxCodeId, input.issue_date, scope.branch]);
  const code = codes.rows[0];
  const expectedRate = input.vat_tax_type === 'TAXABLE' ? '0.100000' : '0.000000';
  if (!code || code.rate !== expectedRate) reject('INVALID_TAX_CODE', 400);
  let original: Awaited<ReturnType<typeof readInvoice>> | null = null;
  if (input.original_invoice_id) {
    original = await readInvoice(ctx, input.original_invoice_id);
    if (!['ISSUED','TRANSMITTED'].includes(original.status) || original.tax_unit_id !== scope.taxUnit
      || original.branch_id !== scope.branch || original.original_invoice_id
      || original.supplier_party_id !== supplierId || original.customer_party_id !== customerId
      || original.vat_direction !== input.vat_direction || original.vat_tax_code_id !== taxCodeId) {
      reject('INVALID_CORRECTION');
    }
    const prior = await ctx.client.query(`SELECT id FROM app.tax_invoice WHERE company_id=$1
      AND original_invoice_id=$2 AND status<>'CANCELLED' AND cancelled_at IS NULL`, [ctx.companyId, original.id]);
    if (prior.rowCount) reject('CORRECTION_ALREADY_EXISTS');
  }
  const lines = [];
  let supply = BigInt(0), tax = BigInt(0);
  for (const line of input.lines) {
    const [whole, fraction = ''] = line.quantity.split('.');
    const scaled = BigInt(whole + fraction.padEnd(6, '0')) * BigInt(line.unit_price_krw);
    if (scaled % BigInt(1000000)) reject('NON_INTEGER_SUPPLY', 400);
    const amount = scaled / BigInt(1000000);
    money.parse(amount.toString());
    const vat = input.vat_tax_type === 'TAXABLE' ? await calculateTaxAmount(ctx.client, ctx.companyId, amount) : BigInt(0);
    const sign = original ? BigInt(-1) : BigInt(1);
    lines.push({ ...line, supply: (amount * sign).toString(), tax: (vat * sign).toString() });
    supply += amount; tax += vat;
  }
  if (supply === BigInt(0) || !money.safeParse((supply + tax).toString()).success) reject('INVALID_TAX_TOTAL', 400);
  if (original && (supply !== BigInt(original.supply_amount_krw) || tax !== BigInt(original.tax_amount_krw))) {
    reject('CORRECTION_TOTAL_MISMATCH', 400);
  }
  const number = await ctx.client.query<{ number: string }>(
    "SELECT app.next_document_no('TI',$1,$2::date) AS number", [scope.taxUnit, input.issue_date]);
  const sign = original ? BigInt(-1) : BigInt(1);
  const inserted = await ctx.client.query(`INSERT INTO app.tax_invoice
    (company_id,branch_id,tax_unit_id,document_no,supplier_party_id,customer_party_id,issue_date,
      supply_amount_krw,tax_amount_krw,original_invoice_id,modification_reason,
      vat_direction,vat_tax_type,vat_deductible,vat_tax_code_id,created_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
  [ctx.companyId, scope.branch, scope.taxUnit, number.rows[0].number, supplierId,
    customerId, input.issue_date, (supply * sign).toString(), (tax * sign).toString(),
    original?.id ?? null, input.modification_reason ?? null, input.vat_direction, input.vat_tax_type,
    code.deductible, taxCodeId, ctx.memberId]);
  const id = inserted.rows[0].id as string;
  for (const [index, line] of lines.entries()) {
    await ctx.client.query(`INSERT INTO app.tax_invoice_line
      (company_id,branch_id,tax_unit_id,tax_invoice_id,line_no,description,quantity,unit_price_krw,
        supply_amount_krw,tax_amount_krw,tax_code_id,created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [ctx.companyId, scope.branch, scope.taxUnit, id, index + 1, line.description, line.quantity,
      line.unit_price_krw, line.supply, line.tax, taxCodeId, ctx.memberId]);
  }
  return readInvoice(ctx, id);
}
