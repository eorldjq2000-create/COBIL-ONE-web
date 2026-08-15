import { z } from 'zod';

export const ExcelUploadTypeSchema = z.enum(['items', 'entries', 'clients']);
export type ExcelUploadType = z.infer<typeof ExcelUploadTypeSchema>;

export const ExcelUploadRequestSchema = z.object({
  fileName: z.string().min(1, '파일명이 누락되었습니다.'),
  detectedType: ExcelUploadTypeSchema,
  data: z.array(z.record(z.string(), z.any())).min(1, '업로드할 데이터가 비어있습니다.')
});

export type ExcelUploadRequest = z.infer<typeof ExcelUploadRequestSchema>;
