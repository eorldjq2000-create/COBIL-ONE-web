import { z } from 'zod';

export const ContractTypeEnum = z.enum(['정규직', '계약직', '단시간', '일용']);
export type ContractType = z.infer<typeof ContractTypeEnum>;

export const WageTypeEnum = z.enum(['월급', '시급', '연봉']);
export type WageType = z.infer<typeof WageTypeEnum>;

export const ContractStatusEnum = z.enum(['DRAFT', 'SENT', 'SIGNED']);
export type ContractStatus = z.infer<typeof ContractStatusEnum>;

export const CreateContractSchema = z.object({
  action: z.literal('CREATE'),
  employee_uid: z.string().min(1, '대상 사원 UID는 필수입니다'),
  contract_type: ContractTypeEnum,
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '시작일은 YYYY-MM-DD 형식이어야 합니다'),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '종료일은 YYYY-MM-DD 형식이어야 합니다').optional().nullable(),
  wage_type: WageTypeEnum,
  wage_amount: z.number().int('급여액은 정수여야 합니다').positive('급여액은 양수여야 합니다'),
  work_hours_per_week: z.number().min(1, '주 소정근로시간은 최소 1시간입니다').max(52, '주 소정근로시간은 최대 52시간입니다'),
  duties: z.string().trim().min(1, '담당 업무는 필수입니다').max(500, '담당 업무는 최대 500자까지 입력 가능합니다'),
});
export type CreateContractInput = z.infer<typeof CreateContractSchema>;

export const SendContractSchema = z.object({
  action: z.literal('SEND'),
  contract_id: z.string().min(1, '계약서 ID는 필수입니다'),
});
export type SendContractInput = z.infer<typeof SendContractSchema>;

export const SignContractSchema = z.object({
  action: z.literal('SIGN'),
  contract_id: z.string().min(1, '계약서 ID는 필수입니다'),
});
export type SignContractInput = z.infer<typeof SignContractSchema>;

export const UpdateContractSchema = z.object({
  action: z.literal('UPDATE'),
  contract_id: z.string().min(1, '계약서 ID는 필수입니다'),
  contract_type: ContractTypeEnum.optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '시작일은 YYYY-MM-DD 형식이어야 합니다').optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '종료일은 YYYY-MM-DD 형식이어야 합니다').optional().nullable(),
  wage_type: WageTypeEnum.optional(),
  wage_amount: z.number().int('급여액은 정수여야 합니다').positive('급여액은 양수여야 합니다').optional(),
  work_hours_per_week: z.number().min(1).max(52).optional(),
  duties: z.string().trim().min(1).max(500).optional(),
});
export type UpdateContractInput = z.infer<typeof UpdateContractSchema>;

export const ContractActionSchema = z.discriminatedUnion('action', [
  CreateContractSchema,
  SendContractSchema,
  SignContractSchema,
  UpdateContractSchema,
]);
export type ContractActionInput = z.infer<typeof ContractActionSchema>;
