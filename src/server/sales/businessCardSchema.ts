import { z } from 'zod';

export const ALLOWED_EXTRACT_FIELDS = [
  'company_name',
  'contact_name',
  'email',
  'phone',
  'address',
  'title',
] as const;

export const FORBIDDEN_FIELDS = [
  'ssn',
  'resident_id',
  'resident_number',
  'rrn',
  'bank_account',
  'card_number',
  'credit_card',
  'account_number',
];

export const BusinessCardOcrRequestSchema = z
  .object({
    file_id: z.string().uuid({ message: '올바른 파일 식별자(UUID)가 필요합니다' }),
    selected_fields: z
      .array(z.enum(ALLOWED_EXTRACT_FIELDS))
      .min(1, '최소 1개 이상의 추출 항목을 선택해야 합니다')
      .default(['company_name', 'contact_name', 'email']),
    notice_version: z.string().min(1, '고지 버전이 필요합니다'),
    consent_acknowledged: z.literal(true, {
      message: '개인정보 수집 및 처리에 동의해야 합니다',
    }),
    idempotency_key: z.string().max(100).optional(),
  })
  .strict()
  .refine(
    (data) => {
      const fieldSet = new Set(data.selected_fields.map((f) => f.toLowerCase()));
      return !FORBIDDEN_FIELDS.some((forbidden) => fieldSet.has(forbidden as any));
    },
    { message: '주민등록번호, 계좌번호, 카드번호 등 민감정보는 선택할 수 없습니다' }
  );

export type BusinessCardOcrRequest = z.infer<typeof BusinessCardOcrRequestSchema>;
