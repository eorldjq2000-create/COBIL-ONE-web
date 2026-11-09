import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { ediVersionSchema } from './schemas';
import { lockEdi } from './types';
import { requireEdiOutbox } from './outbox';
import type { TradeContext } from '@/server/trade/w4/types';

export async function confirmEdiDocument(ctx: TradeContext<z.infer<typeof ediVersionSchema>>) {
  const document = await lockEdi(ctx, ctx.input.row_version, 'approve');
  if (document.status !== 'VALIDATED' || document.direction !== 'IN') {
    throw new HttpError(409, 'INVALID_STATE', 'Validated inbound document required');
  }
  // P/I/B document, fee, audit and ACK hooks must join this exact PoolClient.
  requireEdiOutbox();
}
