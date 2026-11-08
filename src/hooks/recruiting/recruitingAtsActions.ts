import { z } from 'zod';
import { resourcePath, v2Mutate, type V2Context } from '@/lib/v2/client';
import { row } from '@/hooks/hr/useHrRows';

export const postingSchema = z.object({ ...row, posting_no: z.string(), title: z.string(),
  opened_on: z.string(), closes_on: z.string().nullable(), privacy_notice_version: z.string() });
export const candidateSchema = z.object({ ...row, contact_masked: z.string().nullable(),
  consented_at: z.string(), retention_until: z.string() });
export const applicationSchema = z.object({ ...row, job_posting_id: z.uuid(), candidate_id: z.uuid(),
  applied_at: z.string(), status: z.string() });
export const createPostingSchema = z.object({ posting_no: z.string().trim().min(1).max(50),
  title: z.string().trim().min(1).max(200), opened_on: z.iso.date(), closes_on: z.iso.date().nullable(),
  privacy_notice_version: z.string().trim().min(1).max(50) }).strict()
  .refine(value => value.closes_on === null || value.closes_on >= value.opened_on);
export type JobPosting = z.infer<typeof postingSchema>;
export type Candidate = z.infer<typeof candidateSchema>;
export interface JobTemplate { id: string; name: string; questions: unknown[] }

export const applicationTransitions: Record<string, readonly string[]> = {
  APPLIED: ['SCREENING'], SCREENING: ['INTERVIEW'], INTERVIEW: ['OFFERED'],
  OFFERED: ['HIRED', 'REJECTED', 'WITHDRAWN'],
};

export async function updateRecruitingCandidateStage(context: V2Context, application: z.infer<typeof applicationSchema>, to: string) {
  if (!context.companyId || !applicationTransitions[application.status]?.includes(to)) throw new Error('현재 단계를 확인하세요.');
  return v2Mutate(resourcePath('applications', application.id) + '/transition', {
    ...context, method: 'POST', body: JSON.stringify({ from: application.status, to }),
  });
}
