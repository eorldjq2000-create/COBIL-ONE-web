import { z } from 'zod';

export const CreateDestructionJobSchema = z.object({
  data_class: z.string().min(1, '데이터 분류를 입력하세요'),
  cutoff_at: z.string().min(1, '기준일시를 입력하세요'),
});

export const ApproveDestructionJobSchema = z.object({
  notes: z.string().max(500).optional(),
});

export const ExecuteDestructionJobSchema = z.object({
  force_retry_failed: z.boolean().optional(),
});

export const DestructionStatusQuerySchema = z.object({
  id: z.string().uuid('유효한 작업 식별자가 필요합니다'),
});

export type CreateDestructionJobInput = z.infer<typeof CreateDestructionJobSchema>;
export type ApproveDestructionJobInput = z.infer<typeof ApproveDestructionJobSchema>;
export type ExecuteDestructionJobInput = z.infer<typeof ExecuteDestructionJobSchema>;
