import { checkWritePermission } from '@/utils/permissions/serverPermissions';

function getPermFlag(userData: unknown, key: string): boolean | undefined {
  if (userData && typeof userData === 'object') {
    const u = userData as Record<string, unknown>;
    for (const field of ['permissions', 'custom_permissions']) {
      const bag = u[field];
      if (bag && typeof bag === 'object' && key in bag) {
        const val = (bag as Record<string, unknown>)[key];
        if (typeof val === 'boolean') return val;
      }
    }
  }
  return undefined;
}

export async function canWriteCrm(
  uid: string | undefined,
  userData: any,
  company_code: string,
  db: any
): Promise<boolean> {
  const role = userData?.role || '';
  const normRole = (role || '').toLowerCase();
  const isMasterOrAdmin = normRole === 'master' || normRole === 'admin';
  if (isMasterOrAdmin) return true;

  const permFlag = getPermFlag(userData, 'canWriteSales');
  if (permFlag !== undefined) {
    return permFlag;
  }
  if (normRole === 'viewer') {
    return false;
  }
  if (normRole === 'sales_rep') {
    return true;
  }

  const effectiveUid = uid || userData?.uid;
  if (!effectiveUid || !company_code) {
    return false;
  }

  try {
    return await checkWritePermission(effectiveUid, company_code, 'canWriteSales', db);
  } catch {
    return false;
  }
}
