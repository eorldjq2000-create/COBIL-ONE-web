import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { ediVersionSchema } from './schemas';
import { lockEdi } from './types';
import { requireAvailableFile, unavailable, type TradeContext } from '@/server/trade/w4/types';

export async function validateEdiDocument(ctx: TradeContext<z.infer<typeof ediVersionSchema>>) {
  const document = await lockEdi(ctx, ctx.input.row_version, 'update');
  if (document.status !== 'RECEIVED' || document.direction !== 'IN') {
    throw new HttpError(409, 'INVALID_STATE', 'Only received inbound documents can be validated');
  }
  if (!document.raw_file_id) throw new HttpError(409, 'FILE_REQUIRED', 'Raw file required');
  await requireAvailableFile(ctx, document.raw_file_id, 'edi_document', document.id);
  // No row may be silently discarded without the approved format/unit/mapping decoder.
  unavailable('EDI_FORMAT_MAPPING_HANDOFF_REQUIRED');
}
