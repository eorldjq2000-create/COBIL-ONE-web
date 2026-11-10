import { z } from 'zod';
import { DATE_ONLY, validateDateRange } from './accessLogSummary';

export const accessLogReviewSchema = z
  .object({
    period: z
      .object({
        from: z.string().regex(DATE_ONLY),
        to: z.string().regex(DATE_ONLY),
      })
      .strict(),
    result: z.enum(['OK', 'ISSUE_FOUND']),
    note: z.string().max(500).default(''),
    findings: z
      .array(
        z
          .object({
            type: z.enum([
              'DOWNLOAD',
              'OFF_HOURS',
              'HEAVY_ACCESS',
              'DENIED_REPEAT',
              'OVERFLOW',
              'SEAL_ISSUE',
            ]),
            date: z.string().regex(DATE_ONLY),
            uid: z.string().nullable().optional(),
            count: z.number().int().nonnegative().optional(),
            detail: z.union([z.string(), z.number()]).optional(),
          })
          .strict()
      )
      .max(200)
      .default([]),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.result === 'ISSUE_FOUND' && !data.note.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '조치 필요 시 메모를 입력해주세요',
        path: ['note'],
      });
    }
  });

export type AccessLogReviewInput = z.infer<typeof accessLogReviewSchema>;

export async function createAccessLogReview(ctx: {
  client: { query: (text: string, params?: any[]) => Promise<any> };
  companyId: string;
  branchId?: string | null;
  input: AccessLogReviewInput;
}) {
  const { client, companyId, branchId, input } = ctx;
  validateDateRange(input.period.from, input.period.to);

  const res = await client.query(
    `INSERT INTO app.access_log_review (
       company_id, branch_id, created_by, period_from, period_to, result, note, findings
     ) VALUES (
       $1, $2, app.current_actor_id(), $3::date, $4::date, $5, $6, $7::jsonb
     ) RETURNING id, period_from::text, period_to::text, result, note, findings, reviewed_by, reviewed_at`,
    [
      companyId,
      branchId ?? null,
      input.period.from,
      input.period.to,
      input.result,
      input.note ?? '',
      JSON.stringify(input.findings ?? []),
    ]
  );

  return { access_log_review: res.rows[0] };
}
