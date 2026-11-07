import type { PoolClient } from 'pg';
import type { VatInput } from './calc';
import { vatConflict } from './scope';
import type { RunVatInput } from './schema';

interface SourceRow extends VatInput {
  originalId: string | null;
  modificationReason: string | null;
  codeExists: boolean;
  originalValid: boolean;
}

export async function readVatSources(client: PoolClient, companyId: string, input: RunVatInput) {
  // Header snapshots are authoritative; no tax rates or current party data are reapplied.
  const res = await client.query<SourceRow>(
    `SELECT i.id, i.vat_direction AS direction, i.vat_tax_type AS "taxType",
       i.vat_deductible AS deductible, i.vat_tax_code_id AS "taxCodeId",
       i.supply_amount_krw::text AS "supplyAmount", i.tax_amount_krw::text AS "taxAmount",
       i.original_invoice_id AS "originalId", i.modification_reason AS "modificationReason",
       EXISTS (SELECT 1 FROM app.tax_code c WHERE c.company_id=i.company_id
         AND c.id=i.vat_tax_code_id AND c.valid_from<=i.issue_date
         AND (c.valid_to IS NULL OR c.valid_to>=i.issue_date) AND c.cancelled_at IS NULL) AS "codeExists",
       EXISTS (SELECT 1 FROM app.tax_invoice o WHERE o.company_id=i.company_id
         AND o.tax_unit_id=i.tax_unit_id AND o.id=i.original_invoice_id AND o.id<>i.id
         AND o.vat_direction=i.vat_direction
         AND o.status IN ('ISSUED','QUEUED','TRANSMITTED','FAILED')) AS "originalValid"
     FROM app.tax_invoice i WHERE i.company_id=$1 AND i.tax_unit_id=$2
       AND i.issue_date BETWEEN $3::date AND $4::date
       AND i.status IN ('ISSUED','TRANSMITTED') AND i.cancelled_at IS NULL
     ORDER BY i.id FOR UPDATE OF i`,
    [companyId, input.tax_unit_id, input.period_start, input.period_end]);
  for (const source of res.rows) {
    if (!source.codeExists || (source.originalId &&
      (!source.originalValid || !source.modificationReason?.trim())) ||
      (BigInt(source.supplyAmount) < BigInt(0) && !source.originalId)) vatConflict('VAT_SOURCE_INVALID');
  }
  return res.rows;
}
