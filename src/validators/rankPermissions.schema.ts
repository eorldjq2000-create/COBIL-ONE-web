import { z } from 'zod';

export const ALLOWED_RANKS = [
  '사원',
  '주임',
  '대리',
  '과장',
  '차장',
  '팀장',
  '부장',
  '지점장',
  '이사',
  '대표',
] as const;

export type AllowedRank = (typeof ALLOWED_RANKS)[number];

export const RankEnum = z.enum(ALLOWED_RANKS);

export const RankRowSchema = z
  .object({
    canWriteFinance: z.boolean(),
    canWriteSales: z.boolean(),
    canWriteProduction: z.boolean(),
    canManageWarehouse: z.boolean(),
    canApproveOrders: z.boolean(),
    canViewWarehouse: z.boolean(),
    canViewApproval: z.boolean(),
    canViewSales: z.boolean(),
    canViewProduction: z.boolean(),
    canViewLogistics: z.boolean(),
    canViewFinance: z.boolean(),
    canViewHR: z.boolean(),
  })
  .strict();

export const RankPermissionMatrixSchema = z.record(RankEnum, RankRowSchema);

export const UpdateRankPermissionsBodySchema = z
  .object({
    matrix: RankPermissionMatrixSchema,
  })
  .strict();
