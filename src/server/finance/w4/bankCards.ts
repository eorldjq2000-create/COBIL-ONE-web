import { createCipheriv, createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { financeRecord, financeScope, money, positiveMoney, permission, reject, text, uuid,
  version, type FinanceContext } from './schema';
import { assertOpenDate, lockFinancePeriods } from './period';
import { createPostedJournal } from './confirm';

const signed = z.string().refine(value => /^-?(0|[1-9]\d{0,18})$/.test(value)
  && BigInt(value) !== BigInt('0') && BigInt(value) >= -BigInt('9223372036854775807') && BigInt(value) <= BigInt('9223372036854775807'));
export const bankCardsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('REGISTER_ACCOUNT'), bank_code: z.string().regex(/^\d{3}$/),
    account_number: z.string().regex(/^\d{8,20}$/) }).strict(),
  z.object({ action: z.literal('MANUAL_BANK'), bank_account_id: uuid, reference: text,
    occurred_at: z.string().datetime({ offset: true }), amount_krw: signed }).strict(),
  z.object({ action: z.literal('MANUAL_CARD'), corporate_card_id: uuid, reference: text,
    approved_at: z.string().datetime({ offset: true }), amount_krw: positiveMoney }).strict(),
  z.object({ action: z.literal('POST_BANK'), bank_transaction_id: uuid, row_version: version,
    bank_ledger_account_id: uuid, counterpart_account_id: uuid }).strict(),
  z.object({ action: z.literal('COLLECT'), bank_account_id: uuid,
    provider: z.literal('CODEF') }).strict(),
]);
export const bankCardsReadSchema = z.object({ kind: z.enum(['ACCOUNTS','BANK','CARDS']) }).strict();

export async function readBankCards(ctx: FinanceContext, kind: z.infer<typeof bankCardsReadSchema>['kind']) {
  const table = kind === 'ACCOUNTS' ? 'bank_account' : kind === 'BANK' ? 'bank_transaction' : 'card_transaction';
  await permission(ctx, 'read', table);
  const columns = kind === 'ACCOUNTS' ? 'bank_code,masked_account,currency_code'
    : kind === 'BANK' ? 'bank_account_id,occurred_at,amount_krw::text'
      : 'corporate_card_id,approved_at,amount_krw::text';
  const rows = await ctx.client.query(`SELECT id,branch_id,row_version::text,status,${columns}
    FROM app.${table} WHERE company_id=$1 AND cancelled_at IS NULL
      AND ($2::uuid IS NULL OR branch_id=$2) ORDER BY created_at DESC,id LIMIT 500`,
  [ctx.companyId, ctx.branchId ?? null]);
  return { items: rows.rows };
}

function accountEnvelope(company: string, bank: string, number: string) {
  const raw = process.env.FINANCE_ACCOUNT_ENCRYPTION_KEY;
  const mac = process.env.FINANCE_ACCOUNT_HMAC_KEY;
  if (!raw || !mac || !/^[a-fA-F0-9]{64}$/.test(raw) || !/^[a-fA-F0-9]{64}$/.test(mac)
    || raw.toLowerCase() === mac.toLowerCase()) reject('ACCOUNT_KEYS_REQUIRED', 503);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(raw, 'hex'), iv);
  cipher.setAAD(Buffer.from(`finance-account:v1:${company}:${bank}`));
  const encrypted = Buffer.concat([cipher.update(number, 'utf8'), cipher.final()]);
  return { ciphertext: Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), encrypted]),
    hmac: createHmac('sha256', Buffer.from(mac, 'hex')).update(`${company}:${bank}:${number}`).digest() };
}

export async function manageBankCards(ctx: FinanceContext, input: z.infer<typeof bankCardsSchema>) {
  await lockFinancePeriods(ctx.client);
  if (input.action === 'REGISTER_ACCOUNT') {
    await permission(ctx, 'create', 'bank_account');
    const scope = await financeScope(ctx);
    const secret = accountEnvelope(ctx.companyId, input.bank_code, input.account_number);
    const row = await ctx.client.query(`INSERT INTO app.bank_account
      (company_id,branch_id,tax_unit_id,bank_code,account_ciphertext,account_hmac,masked_account,created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,masked_account,status,row_version::text`,
    [ctx.companyId, scope.branch, scope.taxUnit, input.bank_code, secret.ciphertext, secret.hmac,
      `****${input.account_number.slice(-4)}`, ctx.memberId]);
    return row.rows[0];
  }
  if (input.action === 'MANUAL_BANK' || input.action === 'COLLECT') {
    const account = await financeRecord(ctx, 'bank_account', input.bank_account_id, 'status,currency_code');
    await permission(ctx, 'create', 'bank_transaction', account.branch_id);
    if (account.status !== 'ACTIVE' || account.currency_code !== 'KRW') reject('INVALID_ACCOUNT');
    if (input.action === 'COLLECT') reject('CODEF_EXECUTOR_NOT_CONNECTED', 503);
    const day = await ctx.client.query(`SELECT ($1::timestamptz AT TIME ZONE 'Asia/Seoul')::date::text AS day`,
      [input.occurred_at]);
    await assertOpenDate(ctx.client, ctx.companyId, day.rows[0].day, account.branch_id);
    const row = await ctx.client.query(`INSERT INTO app.bank_transaction
      (company_id,branch_id,tax_unit_id,bank_account_id,provider,provider_transaction_id,
        raw_payload,raw_hash,occurred_at,amount_krw,created_by)
      VALUES ($1,$2,$3,$4,'MANUAL',$5,'{}',decode(md5($5),'hex'),$6,$7,$8)
      RETURNING id,status,amount_krw::text,row_version::text`,
    [ctx.companyId, account.branch_id, account.tax_unit_id, account.id,
      input.reference, input.occurred_at, input.amount_krw, ctx.memberId]);
    return row.rows[0];
  }
  if (input.action === 'MANUAL_CARD') {
    const card = await financeRecord(ctx, 'corporate_card', input.corporate_card_id, 'status');
    await permission(ctx, 'create', 'card_transaction', card.branch_id);
    if (card.status !== 'ACTIVE') reject('INVALID_CARD');
    const day = await ctx.client.query(`SELECT ($1::timestamptz AT TIME ZONE 'Asia/Seoul')::date::text AS day`,
      [input.approved_at]);
    await assertOpenDate(ctx.client, ctx.companyId, day.rows[0].day, card.branch_id);
    const row = await ctx.client.query(`INSERT INTO app.card_transaction
      (company_id,branch_id,tax_unit_id,corporate_card_id,provider_transaction_id,approved_at,amount_krw,created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,status,amount_krw::text,row_version::text`,
    [ctx.companyId, card.branch_id, card.tax_unit_id, card.id, input.reference,
      input.approved_at, input.amount_krw, ctx.memberId]);
    return row.rows[0];
  }
  const tx = await financeRecord(ctx, 'bank_transaction', input.bank_transaction_id,
    "status,amount_krw::text,(occurred_at AT TIME ZONE 'Asia/Seoul')::date::text AS day");
  await permission(ctx, 'approve', 'bank_transaction', tx.branch_id);
  if (tx.row_version !== input.row_version || tx.status !== 'UNMATCHED') reject('BANK_ALREADY_PROCESSED');
  const existing = await ctx.client.query(`SELECT id FROM app.journal_entry WHERE company_id=$1
    AND source_type='BANK' AND source_id=$2`, [ctx.companyId, tx.id]);
  if (existing.rowCount) reject('BANK_ALREADY_PROCESSED');
  const amount = BigInt(tx.amount_krw);
  const absolute = money.parse((amount < BigInt('0') ? -amount : amount).toString());
  const accounts = amount > BigInt('0') ? [input.bank_ledger_account_id, input.counterpart_account_id]
    : [input.counterpart_account_id, input.bank_ledger_account_id];
  return createPostedJournal({ ...ctx, branchId: tx.branch_id },
    { header: { posting_date: tx.day, description: 'Bank transaction' }, lines: [
      { account_id: accounts[0], base_debit_amount: absolute, base_credit_amount: '0' },
      { account_id: accounts[1], base_debit_amount: '0', base_credit_amount: absolute },
    ] }, { type: 'BANK', id: tx.id, key: `bank:${tx.id}` });
}
