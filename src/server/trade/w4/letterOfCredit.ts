import Big from 'big.js';
import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { lcCheckSchema } from './schemas';
import { lockTrade, requirePermission, type TradeContext } from './types';

export async function checkLetterOfCredit(ctx: TradeContext<z.infer<typeof lcCheckSchema>>) {
  const lc = await lockTrade(ctx, 'letter_of_credit', ctx.input.row_version);
  await requirePermission(ctx, 'letter_of_credit', 'read', lc.branch_id);
  const expires = lc.expires_on;
  if (lc.status !== 'OPEN' || lc.party_id !== ctx.input.party_id ||
      lc.currency_code !== ctx.input.currency_code || typeof lc.amount !== 'string' ||
      new Big(ctx.input.amount).gt(lc.amount) || typeof expires !== 'string' ||
      ctx.input.shipment_on > expires) {
    throw new HttpError(409, 'LC_CONDITIONS_MISMATCH', 'Letter of credit conditions do not match');
  }
  const party = await ctx.client.query(`SELECT id FROM app.party
    WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL`, [ctx.companyId, ctx.input.party_id]);
  if (party.rows.length !== 1) throw new HttpError(409, 'LC_PARTY_MISMATCH', 'Letter of credit party is unavailable');
  return { id: lc.id, row_version: lc.row_version, conditions_match: true };
}
