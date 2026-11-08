import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { credentialsSchema } from './schemas';
import { lockPartner } from './types';
import { routeId, unavailable, type TradeContext } from '@/server/trade/w4/types';

export async function setCredentials(ctx: TradeContext<z.infer<typeof credentialsSchema>>) {
  const partner = await lockPartner(ctx, routeId(ctx));
  const admin = await ctx.client.query(`SELECT id FROM app.permission_grant
    WHERE company_id=$1 AND member_id=$2 AND action='*' AND resource_type='*'
      AND scope_type='COMPANY' AND cancelled_at IS NULL AND valid_from<=clock_timestamp()
      AND (valid_to IS NULL OR valid_to>clock_timestamp())`, [ctx.companyId, ctx.memberId]);
  if (admin.rows.length === 0) throw new HttpError(403, 'ADMIN_REQUIRED', 'Company administrator required');
  const row = await ctx.client.query(`SELECT row_version::text FROM app.edi_partner
    WHERE company_id=$1 AND id=$2`, [ctx.companyId, partner.id]);
  if (row.rows[0].row_version !== String(ctx.input.row_version)) {
    throw new HttpError(409, 'VERSION_CONFLICT', 'Partner version changed');
  }
  // Never accept raw secrets or resolve an unapproved environment variable name.
  unavailable('EDI_CREDENTIAL_ALLOWLIST_REQUIRED');
}
