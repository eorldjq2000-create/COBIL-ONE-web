import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { hrRoute, text, uuid } from './schema';
import { requireRecruitingPrincipal, type RecruitingAction } from './recruitingToken';

export const resumeIntentSchema = z.object({
  mime_type: z.enum(['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  size_bytes: z.number().int().min(1).max(10 * 1024 * 1024),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export const publicSubmitSchema = z.object({
  company_code: text(50), name: text(200), email: z.email().max(254), file_id: uuid,
  consent: z.object({ accepted: z.literal(true), privacy_notice_version: text(50) }).strict(),
}).strict();

export function publicRecruitingRoute(action: RecruitingAction) {
  return hrRoute(defineRoute({
    method: action === 'read' ? 'GET' : 'POST', successStatus: 200, idempotencyStoreBody: false,
    schema: action === 'read' ? z.object({}).strict() : action === 'submit' ? publicSubmitSchema : resumeIntentSchema,
    handler: ctx => requireRecruitingPrincipal(ctx, action),
  }));
}
