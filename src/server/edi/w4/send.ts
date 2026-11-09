import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { ediVersionSchema } from './schemas';
import { lockEdi } from './types';
import { requireEdiOutbox } from './outbox';
import type { TradeContext } from '@/server/trade/w4/types';

export async function sendEdiDocument(ctx: TradeContext<z.infer<typeof ediVersionSchema>>) {
  const document = await lockEdi(ctx, ctx.input.row_version, 'approve');
  if (document.direction !== 'OUT' || document.status !== 'VALIDATED') {
    throw new HttpError(409, 'INVALID_STATE', 'Validated outbound document required');
  }
  // No SFTP/VAN SDK, socket or fetch may bypass safe outbound or the shared worker.
  requireEdiOutbox();
}
