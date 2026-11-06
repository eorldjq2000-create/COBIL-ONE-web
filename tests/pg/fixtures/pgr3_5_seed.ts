import crypto from 'node:crypto';
import type { Client } from 'pg';
import type { SeedData } from './seed';

export async function seedQualitySpec(client: Client, seed: SeedData) {
  const id = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.quality_spec
     (id, company_id, item_id, revision, valid_from, sampling_plan)
     VALUES ($1, $2, $3, 'R5-1', '2026-01-01', '{"sample_size":5}')`,
    [id, seed.companyAId, seed.itemId]
  );
  return id;
}

export async function seedJournalLines(client: Client, seed: SeedData, journalId: string) {
  await client.query(
    `INSERT INTO app.journal_line
     (company_id, journal_entry_id, line_no, account_id, base_debit_amount, base_credit_amount)
     VALUES ($1, $2, 1, $3, 1000, 0), ($1, $2, 2, $4, 0, 1000)`,
    [seed.companyAId, journalId, seed.arAccountId, seed.revAccountId]
  );
}

export function taxInvoiceBody(seed: SeedData): Record<string, unknown> {
  return {
    supplier_party_id: seed.partyId,
    customer_party_id: seed.partyId,
    counterparty_biz_reg_no: '1234567890',
    counterparty_company_name: '시험 거래처',
    counterparty_representative_name: '시험 대표',
    legal_snapshot: { personal: { test_marker: 'PGR3-5-HIDDEN' } },
    issue_date: '2026-11-07',
    supply_amount_krw: '1000',
    tax_amount_krw: '100',
  };
}

export const readOnlyTables = [
  'quality_result',
  'accounting_period',
  'journal_line',
  'open_item',
  'open_item_allocation',
  'exchange_rate_snapshot',
  'tax_invoice_line',
  'tax_transmission_attempt',
  'vat_return_line',
] as const;
