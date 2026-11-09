import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { ackSchema } from './schemas';
import { lockEdi } from './types';
import { unavailable, type TradeContext } from '@/server/trade/w4/types';

export async function acknowledgeEdiDocument(ctx: TradeContext<z.infer<typeof ackSchema>>) {
  const document = await lockEdi(ctx, ctx.input.row_version, 'update');
  if (document.partner_message_id !== ctx.input.partner_message_id || document.direction !== 'OUT' ||
      !['PROCESSED', 'ACKED'].includes(document.status)) {
    throw new HttpError(409, 'ACK_STATE_MISMATCH', 'Acknowledgement does not match an outbound document');
  }
  // Unknown/reordered ACKs cannot roll back a confirmed state; no writes before proof.
  unavailable('EDI_ACK_AUTH_HANDOFF_REQUIRED');
}
