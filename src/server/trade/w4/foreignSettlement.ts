import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { settleSchema } from './schemas';
import { lockTrade, requirePermission, unavailable, type TradeContext } from './types';

export async function settleForeignCurrency(ctx: TradeContext<z.infer<typeof settleSchema>>) {
  const shipment = await lockTrade(ctx, 'import_shipment', ctx.input.row_version);
  await requirePermission(ctx, 'import_shipment', 'approve', shipment.branch_id);
  if (shipment.status !== 'RECEIVED') throw new HttpError(409, 'INVALID_STATE', 'Shipment must be received');
  const period = await ctx.client.query(`SELECT id,status FROM app.accounting_period
    WHERE company_id=$1 AND starts_on<=$2::date AND ends_on>=$2::date
      AND cancelled_at IS NULL ORDER BY id FOR SHARE`, [ctx.companyId, ctx.input.settled_on]);
  if (period.rows.length !== 1 || period.rows[0].status !== 'OPEN') {
    throw new HttpError(409, 'ACCOUNTING_PERIOD_CLOSED', 'An open accounting period is required');
  }
  if (ctx.input.exchange_rate_date > ctx.input.settled_on) {
    throw new HttpError(400, 'INVALID_RATE_DATE', 'Exchange rate date is after settlement');
  }
  const rate = await ctx.client.query(`SELECT id FROM app.exchange_rate_snapshot
    WHERE company_id=$1 AND from_currency=$2 AND to_currency='KRW'
      AND rate_date=$3::date AND source=$4 AND rate=$5::numeric
      AND cancelled_at IS NULL FOR SHARE`, [ctx.companyId, ctx.input.currency_code,
    ctx.input.exchange_rate_date, ctx.input.exchange_rate_source, ctx.input.exchange_rate]);
  if (rate.rows.length !== 1) throw new HttpError(409, 'EXCHANGE_RATE_REQUIRED', 'Approved rate snapshot is required');
  // No invented journal, receipt cost or payment rows before the F/I handoff.
  unavailable('IMPORT_SETTLEMENT_HANDOFF_REQUIRED');
}
