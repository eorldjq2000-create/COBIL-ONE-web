import { z } from 'zod';

export interface LocationMaster {
  id: string;
  warehouse_id: string;
  zone: string;
  rack: string;
  bin: string;
  code: string;
  code_norm: string;
  name: string;
  is_active: boolean;
  branch_uid: string | null;
  created_at: any;
  created_by: string;
  updated_at: any;
  updated_by: string;
}

export const createLocationSchema = z.object({
  warehouse_id: z.string().trim().min(1, '창고 ID는 필수입니다.'),
  code: z.string().trim().min(1, '위치 코드는 필수입니다.').max(30, '위치 코드는 최대 30자입니다.'),
  zone: z.string().trim().max(50).optional(),
  rack: z.string().trim().max(50).optional(),
  bin: z.string().trim().max(50).optional(),
  name: z.string().trim().max(100).optional(),
}).strict();

export type CreateLocationInput = z.infer<typeof createLocationSchema>;

export const updateLocationSchema = z.object({
  code: z.string().trim().min(1).max(30).optional(),
  zone: z.string().trim().max(50).optional(),
  rack: z.string().trim().max(50).optional(),
  bin: z.string().trim().max(50).optional(),
  name: z.string().trim().max(100).optional(),
  is_active: z.boolean().optional(),
}).strict();

export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;

export type LocationErrorCode =
  | 'WAREHOUSE_NOT_FOUND'
  | 'CODE_TAKEN'
  | 'BRANCH_FORBIDDEN'
  | 'LOCATION_NOT_FOUND'
  | 'INVALID_CODE'
  | 'PERMISSION_DENIED'
  | 'INVALID_REQUEST'
  | 'INTERNAL_ERROR';
