import { z } from 'zod';
import { runDepreciation } from '@/server/engines/depreciation/runDepreciation';
import { createPostedJournal } from './confirm';
import { assertOpenDate, lockFinancePeriods } from './period';
import { date, financeRecord, money, permission, positiveMoney, reject, uuid, version, type FinanceContext } from './schema';

export const assetsSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('SCHEDULE'),
    fixed_asset_id: uuid,
  }).strict(),
  z.object({
    action: z.literal('POST_DEPRECIATION'),
    schedule_id: uuid,
    row_version: version,
    depreciation_expense_account_id: uuid,
    accumulated_depreciation_account_id: uuid,
  }).strict(),
  z.object({
    action: z.literal('DISPOSE'),
    fixed_asset_id: uuid,
    row_version: version,
    disposal_date: date,
    disposal_proceeds_krw: money.default('0'),
    cash_account_id: uuid.optional(),
    asset_account_id: uuid,
    accumulated_depreciation_account_id: uuid,
    gain_loss_account_id: uuid,
  }).strict(),
]);

export const assetsReadSchema = z.object({
  asset_id: uuid.optional(),
}).strict();

export async function readAssets(ctx: FinanceContext, assetId?: string) {
  if (assetId) {
    const asset = await financeRecord(ctx, 'fixed_asset', assetId,
      'asset_no,name,acquired_on::text,acquisition_cost_krw::text,useful_life_months,residual_value_krw::text,status,depreciation_method');
    await permission(ctx, 'read', 'fixed_asset', asset.branch_id);
    const schedules = await ctx.client.query(`SELECT id,posting_date::text,amount_krw::text,status,journal_entry_id,row_version::text
      FROM app.depreciation_schedule WHERE company_id=$1 AND fixed_asset_id=$2 AND cancelled_at IS NULL ORDER BY posting_date`,
      [ctx.companyId, assetId]);
    const events = await ctx.client.query(`SELECT id,event_type,event_date::text,amount_krw::text,journal_entry_id
      FROM app.asset_event WHERE company_id=$1 AND fixed_asset_id=$2 AND cancelled_at IS NULL ORDER BY event_date`,
      [ctx.companyId, assetId]);
    return { ...asset, schedules: schedules.rows, events: events.rows };
  }
  await permission(ctx, 'read', 'fixed_asset');
  const rows = await ctx.client.query(`SELECT id,asset_no,name,acquired_on::text,acquisition_cost_krw::text,status,row_version::text
    FROM app.fixed_asset WHERE company_id=$1 AND cancelled_at IS NULL
      AND ($2::uuid IS NULL OR branch_id=$2) ORDER BY asset_no`,
    [ctx.companyId, ctx.branchId ?? null]);
  return { items: rows.rows };
}

export async function manageAssets(ctx: FinanceContext, input: z.infer<typeof assetsSchema>) {
  if (input.action === 'SCHEDULE') {
    const asset = await financeRecord(ctx, 'fixed_asset', input.fixed_asset_id, 'branch_id,status');
    await permission(ctx, 'approve', 'depreciation_schedule', asset.branch_id);
    return runDepreciation(ctx.client, ctx.companyId, { fixed_asset_id: input.fixed_asset_id });
  }

  await lockFinancePeriods(ctx.client);

  if (input.action === 'POST_DEPRECIATION') {
    const res = await ctx.client.query(`SELECT s.id,s.fixed_asset_id,s.posting_date::text,s.amount_krw::text,s.status,
        s.row_version::text,s.journal_entry_id,a.asset_no,a.branch_id,a.tax_unit_id
      FROM app.depreciation_schedule s
      JOIN app.fixed_asset a ON a.id=s.fixed_asset_id
      WHERE s.company_id=$1 AND s.id=$2 AND s.cancelled_at IS NULL FOR UPDATE`,
      [ctx.companyId, input.schedule_id]);
    const schedule = res.rows[0];
    if (!schedule) reject('NOT_FOUND', 404);
    if (schedule.row_version !== input.row_version) reject('STALE_VERSION');
    if (schedule.status === 'POSTED' || schedule.journal_entry_id) reject('ALREADY_POSTED');
    await permission(ctx, 'approve', 'depreciation_schedule', schedule.branch_id);
    await assertOpenDate(ctx.client, ctx.companyId, schedule.posting_date, schedule.branch_id);

    const amount = money.parse(schedule.amount_krw);
    const entry = await createPostedJournal({ ...ctx, branchId: schedule.branch_id }, {
      header: { posting_date: schedule.posting_date, description: `감가상각: ${schedule.asset_no}` },
      lines: [
        { account_id: input.depreciation_expense_account_id, base_debit_amount: amount, base_credit_amount: '0' },
        { account_id: input.accumulated_depreciation_account_id, base_debit_amount: '0', base_credit_amount: amount },
      ],
    }, { type: 'DEPRECIATION', id: schedule.id, key: `depreciation:${schedule.id}` });

    await ctx.client.query(`UPDATE app.depreciation_schedule SET status='POSTED',journal_entry_id=$3,updated_by=$4
      WHERE company_id=$1 AND id=$2`, [ctx.companyId, schedule.id, entry.id, ctx.memberId]);

    return { schedule_id: schedule.id, journal_entry_id: entry.id, status: 'POSTED' };
  }

  // DISPOSE
  const asset = await financeRecord(ctx, 'fixed_asset', input.fixed_asset_id,
    'asset_no,name,acquisition_cost_krw::text,status');
  if (asset.row_version !== input.row_version) reject('STALE_VERSION');
  if (asset.status !== 'ACTIVE') reject('INVALID_ASSET_STATUS');
  await permission(ctx, 'approve', 'fixed_asset', asset.branch_id);
  await assertOpenDate(ctx.client, ctx.companyId, input.disposal_date, asset.branch_id);

  const accumRes = await ctx.client.query(`SELECT COALESCE(SUM(amount_krw), 0)::text AS accum
    FROM app.depreciation_schedule WHERE company_id=$1 AND fixed_asset_id=$2 AND status='POSTED' AND cancelled_at IS NULL`,
    [ctx.companyId, asset.id]);
  const cost = BigInt(asset.acquisition_cost_krw);
  const accum = BigInt(accumRes.rows[0].accum);
  const bookValue = cost - accum;
  const proceeds = BigInt(input.disposal_proceeds_krw);
  const diff = proceeds - bookValue;

  const lines: Array<{ account_id: string; base_debit_amount: string; base_credit_amount: string }> = [];
  lines.push({ account_id: input.asset_account_id, base_debit_amount: '0', base_credit_amount: cost.toString() });
  if (accum > BigInt('0')) {
    lines.push({ account_id: input.accumulated_depreciation_account_id, base_debit_amount: accum.toString(), base_credit_amount: '0' });
  }
  if (proceeds > BigInt('0') && input.cash_account_id) {
    lines.push({ account_id: input.cash_account_id, base_debit_amount: proceeds.toString(), base_credit_amount: '0' });
  }
  if (diff > BigInt('0')) {
    lines.push({ account_id: input.gain_loss_account_id, base_debit_amount: '0', base_credit_amount: diff.toString() });
  } else if (diff < BigInt('0')) {
    lines.push({ account_id: input.gain_loss_account_id, base_debit_amount: (-diff).toString(), base_credit_amount: '0' });
  }

  const entry = await createPostedJournal({ ...ctx, branchId: asset.branch_id }, {
    header: { posting_date: input.disposal_date, description: `고정자산 처분: ${asset.asset_no}` },
    lines,
  }, { type: 'ASSET_DISPOSAL', id: asset.id, key: `asset_disposal:${asset.id}` });

  await ctx.client.query(`UPDATE app.fixed_asset SET status='DISPOSED',updated_by=$3 WHERE company_id=$1 AND id=$2`,
    [ctx.companyId, asset.id, ctx.memberId]);
  await ctx.client.query(`INSERT INTO app.asset_event (company_id,branch_id,tax_unit_id,fixed_asset_id,event_type,event_date,amount_krw,journal_entry_id,created_by)
    VALUES ($1,$2,$3,$4,'DISPOSAL',$5,$6,$7,$8)`,
    [ctx.companyId, asset.branch_id, asset.tax_unit_id, asset.id, input.disposal_date, proceeds.toString(), entry.id, ctx.memberId]);

  return { asset_id: asset.id, status: 'DISPOSED', journal_entry_id: entry.id };
}
