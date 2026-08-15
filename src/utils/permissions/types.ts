import type { UserPermissions } from "@/contexts/AuthContext";
import type { RankType } from "@/constants/rankWeight";

// 향후 쓰기 권한이 추가될 때마다 이곳 배열에만 추가하면 시스템 전반에 일괄 적용됨 (단일 진실 출처)
export const WRITE_PERMISSION_KEYS = new Set<keyof UserPermissions>([
  'canWriteFinance',
  'canWriteSales',
  'canWriteProduction',
  'canManageWarehouse',
  'canApproveOrders'
]);

// 직급별 매트릭스 타입 정의
export type RankPermissionMatrix = {
  [rank in RankType]?: {
    [moduleKey in keyof UserPermissions]?: boolean;
  };
};

export type EffectivePermissionSource = 
  | 'individual' 
  | 'department_block' 
  | 'rank_matrix' 
  | 'legacy_threshold' 
  | 'master' 
  | 'tenant_mismatch';

export interface PermissionContext {
  userData: FirebaseFirestore.DocumentData | null;
  deptAllowedModules: Set<string> | null;
  matrix: RankPermissionMatrix | null;
  isLegacyFallback: boolean;
}
