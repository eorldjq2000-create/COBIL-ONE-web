import { createHash } from 'node:crypto';
import { reject, type FinanceContext } from './schema';

export async function ensureDefaultTaxCodes(ctx: FinanceContext) {
  await ctx.client.query(
    `INSERT INTO app.tax_code (company_id, code, name, rate, deductible, valid_from, source, created_by)
     VALUES
       ($1, 'VAT10', '과세 (10%)', 0.100000, true, '1900-01-01', 'SYSTEM', $2),
       ($1, 'ZERO0', '영세 (0%)', 0.000000, true, '1900-01-01', 'SYSTEM', $2),
       ($1, 'EXEMPT0', '면세 (0%)', 0.000000, false, '1900-01-01', 'SYSTEM', $2)
     ON CONFLICT (company_id, code, valid_from) DO NOTHING`,
    [ctx.companyId, ctx.memberId]
  );
}

export async function resolveTaxUnit(
  ctx: FinanceContext,
  scope: { branch: string | null; taxUnit: string | null }
) {
  if (scope.taxUnit) return scope;
  if (ctx.branchId) reject('TAX_UNIT_REQUIRED', 400);
  const found = await ctx.client.query<{ id: string }>(
    `SELECT id FROM app.tax_unit
     WHERE company_id = $1 AND status = 'ACTIVE'
     ORDER BY created_at ASC, id ASC LIMIT 1 FOR SHARE`,
    [ctx.companyId]
  );
  if (!found.rows[0]) reject('TAX_UNIT_REQUIRED', 400);
  return { branch: null, taxUnit: found.rows[0].id };
}

async function ensureSelfParty(ctx: FinanceContext): Promise<string> {
  const existing = await ctx.client.query<{ id: string }>(
    `SELECT id FROM app.party WHERE company_id = $1 AND (id = $1 OR party_code = '__SELF__') AND cancelled_at IS NULL LIMIT 1`,
    [ctx.companyId]
  );
  if (existing.rows[0]) return existing.rows[0].id;
  const comp = await ctx.client.query<{ name: string }>(
    `SELECT legal_name AS name FROM app.company WHERE id = $1`,
    [ctx.companyId]
  );
  const legalName = comp.rows[0]?.name || '자사';
  const ins = await ctx.client.query<{ id: string }>(
    `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name, status, created_by)
     VALUES ($1, $1, '__SELF__', $2, lower($2), 'ACTIVE', $3)
     ON CONFLICT (company_id, party_code) DO UPDATE SET status = 'ACTIVE'
     RETURNING id`,
    [ctx.companyId, legalName, ctx.memberId]
  );
  return ins.rows[0].id;
}

async function resolveCounterpartyByName(ctx: FinanceContext, name: string): Promise<string> {
  const trimmed = name.trim();
  const found = await ctx.client.query<{ id: string }>(
    `SELECT id FROM app.party
     WHERE company_id = $1 AND status = 'ACTIVE' AND cancelled_at IS NULL
       AND (legal_name = $2 OR trade_name = $2 OR normalized_name = lower($2))
     ORDER BY created_at ASC LIMIT 1`,
    [ctx.companyId, trimmed]
  );
  if (found.rows[0]) return found.rows[0].id;
  const code = `AUTO-${createHash('sha256').update(trimmed).digest('hex').slice(0, 12).toUpperCase()}`;
  const ins = await ctx.client.query<{ id: string }>(
    `INSERT INTO app.party (company_id, party_code, legal_name, normalized_name, status, created_by)
     VALUES ($1, $2, $3, lower($3), 'ACTIVE', $4)
     ON CONFLICT (company_id, party_code) DO UPDATE SET status = 'ACTIVE'
     RETURNING id`,
    [ctx.companyId, code, trimmed, ctx.memberId]
  );
  return ins.rows[0].id;
}

export async function resolveInvoicePartiesAndCode(
  ctx: FinanceContext,
  branch: string | null,
  input: {
    issue_date: string;
    supplier_party_id?: string;
    customer_party_id?: string;
    counterparty_name?: string;
    tax_code_id?: string;
    vat_direction: 'SALES' | 'PURCHASE';
    vat_tax_type: 'TAXABLE' | 'ZERO_RATE' | 'EXEMPT';
  }
) {
  let supplierId = input.supplier_party_id;
  let customerId = input.customer_party_id;
  const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

  if (input.vat_direction === 'SALES') {
    if (!supplierId || supplierId === ctx.companyId || supplierId === ZERO_UUID) {
      const check = supplierId
        ? await ctx.client.query(`SELECT id FROM app.party WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL`, [ctx.companyId, supplierId])
        : { rowCount: 0 };
      if (!check.rowCount) supplierId = await ensureSelfParty(ctx);
    }
    if ((!customerId || customerId === ZERO_UUID) && input.counterparty_name) {
      customerId = await resolveCounterpartyByName(ctx, input.counterparty_name);
    }
  } else {
    if (!customerId || customerId === ctx.companyId || customerId === ZERO_UUID) {
      const check = customerId
        ? await ctx.client.query(`SELECT id FROM app.party WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL`, [ctx.companyId, customerId])
        : { rowCount: 0 };
      if (!check.rowCount) customerId = await ensureSelfParty(ctx);
    }
    if ((!supplierId || supplierId === ZERO_UUID) && input.counterparty_name) {
      supplierId = await resolveCounterpartyByName(ctx, input.counterparty_name);
    }
  }

  if (!supplierId || !customerId || supplierId === customerId) reject('INVALID_TAX_PARTIES', 400);

  let taxCodeId = input.tax_code_id;
  if (!taxCodeId || taxCodeId === ZERO_UUID) {
    await ensureDefaultTaxCodes(ctx);
    const defaultCode = input.vat_tax_type === 'TAXABLE' ? 'VAT10' : input.vat_tax_type === 'ZERO_RATE' ? 'ZERO0' : 'EXEMPT0';
    const found = await ctx.client.query<{ id: string }>(
      `SELECT id FROM app.tax_code WHERE company_id = $1 AND code = $2 AND cancelled_at IS NULL ORDER BY valid_from DESC LIMIT 1`,
      [ctx.companyId, defaultCode]
    );
    taxCodeId = found.rows[0]?.id;
  }
  if (!taxCodeId) reject('INVALID_TAX_CODE', 400);

  return { supplierId, customerId, taxCodeId, branch };
}
