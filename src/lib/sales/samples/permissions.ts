import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';

export function getPermFlag(userData: unknown, key: string): boolean | undefined {
  if (!userData || typeof userData !== 'object') return undefined;
  const u = userData as Record<string, Record<string, unknown> | undefined>;
  for (const f of ['permissions', 'custom_permissions'] as const) {
    const v = u[f]?.[key];
    if (typeof v === 'boolean') return v;
  }
  return undefined;
}

export async function checkSalesWrite(
  userData: unknown,
  role: string | undefined,
  uid: string | undefined,
  company_code: string
): Promise<boolean> {
  const normRole = (role || '').toLowerCase();
  if (normRole === 'master' || normRole === 'admin') return true;
  const p = getPermFlag(userData, 'canWriteSales');
  if (p !== undefined) return p;
  if (normRole === 'viewer') return false;
  if (normRole === 'sales_rep') return true;
  if (!uid) return false;
  try {
    return await checkWritePermission(uid, company_code, 'canWriteSales', getAdminDb());
  } catch {
    return false;
  }
}
