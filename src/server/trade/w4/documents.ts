import Big from 'big.js';
import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { extractSchema, reviewSchema, reviewedFieldsSchema } from './schemas';
import { lockTrade, requireAvailableFile, requirePermission, unavailable, type TradeContext } from './types';

export async function extractTradeDocument(ctx: TradeContext<z.infer<typeof extractSchema>>) {
  if (!ctx.input.consent) throw new HttpError(403, 'AI_CONSENT_REQUIRED', 'Provider notice and consent are required');
  const document = await lockTrade(ctx, 'trade_document', ctx.input.row_version);
  await requirePermission(ctx, 'trade_document', 'update', document.branch_id);
  if (document.status !== 'UPLOADED') throw new HttpError(409, 'INVALID_STATE', 'Document must be uploaded');
  if (typeof document.file_object_id !== 'string') throw new HttpError(409, 'FILE_REQUIRED', 'Source file required');
  await requireAvailableFile(ctx, document.file_object_id, 'trade_document', document.id);
  // D-S must supply notice verification, source minimization and the safe outbound executor.
  // Neither a model response nor client text is allowed to write the ledger here.
  unavailable('TRADE_AI_HANDOFF_REQUIRED');
}

export async function reviewTradeDocument(ctx: TradeContext<z.infer<typeof reviewSchema>>) {
  const document = await lockTrade(ctx, 'trade_document', ctx.input.row_version);
  await requirePermission(ctx, 'trade_document', 'approve', document.branch_id);
  if (document.status !== 'EXTRACTED') throw new HttpError(409, 'INVALID_STATE', 'Document must be extracted');
  if (typeof document.file_object_id !== 'string') throw new HttpError(409, 'FILE_REQUIRED', 'Source file required');
  await requireAvailableFile(ctx, document.file_object_id, 'trade_document', document.id);
  const proposal = reviewedFieldsSchema.safeParse(document.extracted_fields);
  if (!proposal.success || proposal.data.currency_code !== ctx.input.fields.currency_code ||
      !new Big(proposal.data.amount).eq(ctx.input.fields.amount) ||
      !new Big(proposal.data.quantity).eq(ctx.input.fields.quantity)) {
    throw new HttpError(409, 'REVIEW_MISMATCH', 'Reviewed fields do not match the proposal');
  }
  // Matching untrusted fields alone does not prove source/LC validation.
  unavailable('TRADE_SOURCE_REVIEW_HANDOFF_REQUIRED');
}
