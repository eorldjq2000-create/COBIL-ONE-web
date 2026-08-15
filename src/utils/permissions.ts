export {
  WRITE_PERMISSION_KEYS,
  type RankPermissionMatrix,
  type EffectivePermissionSource,
  type PermissionContext
} from './permissions/types';

export {
  buildMatrixFromThreshold,
  hasPermission,
  isCompanyWideScope,
  getViewableBranchSet
} from './permissions/clientPermissions';

export {
  fetchPermissionContext,
  evaluateEffectivePermission,
  getEffectivePermissionBreakdown,
  getEffectivePermissionBreakdownBatch,
  checkWritePermission
} from './permissions/serverPermissions';
