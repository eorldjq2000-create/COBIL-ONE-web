import { z } from 'zod';
import { journalEntryTarget } from '@/server/import/targets/journal-entry';
import { money, permission, reject, text, uuid, type FinanceContext } from './schema';

const templateLine = z.object({
  account_id: uuid,
  base_debit_amount: money.default('0'),
  base_credit_amount: money.default('0'),
  memo: text.optional(),
}).strict();

export const journalToolsSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('SAVE_TEMPLATE'),
    name: text,
    description: text.optional(),
    lines: z.array(templateLine).min(2).max(100),
  }).strict(),
  z.object({
    action: z.literal('GET_TEMPLATES'),
    name: text.optional(),
  }).strict(),
  z.object({
    action: z.literal('OCR_EXTRACT'),
    source_type: z.enum(['RECEIPT', 'TAX_INVOICE', 'BUSINESS_CARD', 'TRADE_DOC']),
    raw_text: text,
    provider_consent: z.boolean(),
  }).strict(),
  z.object({
    action: z.literal('MAP_IMPORT'),
    rows: z.array(z.record(z.string(), z.string())).min(1).max(500),
  }).strict(),
]);

export function maskSensitiveInfo(raw: string): string {
  return raw
    .replace(/\b\d{6}-[1-4]\d{6}\b/g, '******-*******')
    .replace(/\b\d{3,6}[-\s]\d{2,6}[-\s]\d{3,6}\b/g, '***-***-***');
}

export async function manageJournalTools(ctx: FinanceContext, input: z.infer<typeof journalToolsSchema>) {
  if (input.action === 'SAVE_TEMPLATE') {
    await permission(ctx, 'create', 'journal_entry');
    const key = `journal_template:${input.name}`;
    const value = JSON.stringify({ name: input.name, description: input.description, lines: input.lines });
    await ctx.client.query(`SELECT app.manage_company_setting('SET', $1, $2, $3::jsonb)`,
      [ctx.companyId, key, value]);
    return { name: input.name, description: input.description, lines: input.lines };
  }

  if (input.action === 'GET_TEMPLATES') {
    await permission(ctx, 'read', 'journal_entry');
    const res = await ctx.client.query(`SELECT setting_key, value FROM app.company_setting
      WHERE company_id = $1 AND setting_key LIKE 'journal_template:%' AND cancelled_at IS NULL`, [ctx.companyId]);
    const templates = res.rows.map(r => r.value);
    if (input.name) {
      return { templates: templates.filter((t: any) => t.name === input.name) };
    }
    return { templates };
  }

  if (input.action === 'OCR_EXTRACT') {
    if (!input.provider_consent) reject('PROVIDER_CONSENT_REQUIRED', 400);
    maskSensitiveInfo(input.raw_text);
    reject('OCR_EXECUTOR_NOT_CONNECTED', 503);
  }

  // MAP_IMPORT
  await permission(ctx, 'create', 'journal_entry');
  const results = [];
  for (const raw of input.rows) {
    const normalized = { ...raw };
    const errors = await journalEntryTarget.validateRow!(ctx.client, ctx.companyId, normalized, raw);
    results.push({ raw, normalized, errors, valid: errors.length === 0 });
  }
  return { mapped_count: results.length, items: results };
}
