import { z } from 'zod';
import type { CertificationStatus } from '@/lib/qms/certifications/types';

export const certificationStatusEnum = z.enum([
  'DRAFT',
  'ACTIVE',
  'AUDIT_PENDING',
  'SUSPENDED',
  'EXPIRED',
  'REVOKED',
  'CANCELLED',
]);

export function isValidYmd(dateStr: string): boolean {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const maxDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d >= 1 && d <= maxDay;
}

export const createCertSchema = z
  .object({
    type: z.string().trim().min(1, '인증 종류는 필수입니다.'),
    name: z.string().trim().min(1, '인증명은 필수입니다.'),
    body: z.string().trim().min(1, '인증기관은 필수입니다.'),
    cert_no: z.string().trim().min(1, '인증번호는 필수입니다.'),
    issued: z.string().trim().refine(isValidYmd, '올바른 발급일자를 입력하세요 (YYYY-MM-DD).'),
    expires: z.string().trim().refine(isValidYmd, '올바른 만료일자를 입력하세요 (YYYY-MM-DD).'),
    surveillance_dates: z.array(z.string().trim().refine(isValidYmd, '올바른 사후심사일자 형식이어야 합니다.')).default([]),
    doc_ids: z.array(z.string().trim()).default([]),
    ncr_ids: z.array(z.string().trim()).default([]),
    status: certificationStatusEnum.default('ACTIVE'),
    cost_won: z.number().int().min(0, '금액은 0원 이상이어야 합니다.').default(0),
    notes: z.string().max(1000, '비고는 1000자 이하이어야 합니다.').default(''),
    branch_uid: z.string().nullable().optional().default(null),
  })
  .refine((data) => data.expires >= data.issued, {
    message: '만료일자는 발급일자보다 이후여야 합니다.',
    path: ['expires'],
  });

export const updateCertSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    body: z.string().trim().min(1).optional(),
    cert_no: z.string().trim().min(1).optional(),
    issued: z.string().trim().refine(isValidYmd, '올바른 발급일자 형식이어야 합니다.').optional(),
    expires: z.string().trim().refine(isValidYmd, '올바른 만료일자 형식이어야 합니다.').optional(),
    surveillance_dates: z.array(z.string().trim().refine(isValidYmd)).optional(),
    doc_ids: z.array(z.string().trim()).optional(),
    ncr_ids: z.array(z.string().trim()).optional(),
    cost_won: z.number().int().min(0).optional(),
    notes: z.string().max(1000).optional(),
    branch_uid: z.string().nullable().optional(),
  })
  .refine(
    (data) => {
      if (data.issued && data.expires) {
        return data.expires >= data.issued;
      }
      return true;
    },
    {
      message: '만료일자는 발급일자보다 이후여야 합니다.',
      path: ['expires'],
    }
  );

export const transitionCertSchema = z.object({
  next_status: certificationStatusEnum,
  reason: z.string().trim().max(500, '사유는 500자 이하이어야 합니다.').optional().default(''),
  note: z.string().trim().max(500).optional().default(''),
});

export type CreateCertInput = z.infer<typeof createCertSchema>;
export type UpdateCertInput = z.infer<typeof updateCertSchema>;
export type TransitionCertInput = z.infer<typeof transitionCertSchema>;
