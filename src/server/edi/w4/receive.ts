import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { receiveSchema } from './schemas';
import { lockPartner } from './types';
import { requirePermission, unavailable, type TradeContext } from '@/server/trade/w4/types';

export async function receiveEdiDocument(ctx: TradeContext<z.infer<typeof receiveSchema>>) {
  const partner = await lockPartner(ctx, ctx.input.edi_partner_id);
  await requirePermission(ctx, 'edi_document', 'create', partner.branch_id);
  if (partner.schema_version !== ctx.input.schema_version) {
    throw new HttpError(409, 'EDI_SCHEMA_MISMATCH', 'Partner schema does not match');
  }
  // A user session and company header never substitute for partner proof.
  // Signature canonicalization, timestamp window and durable nonce rules need C/X approval.
  unavailable('EDI_PARTNER_AUTH_HANDOFF_REQUIRED');
}
