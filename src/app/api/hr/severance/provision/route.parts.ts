export function hasSeveranceAccess(userData: any): boolean {
  if (!userData) return false;
  if (userData.role === 'master' || userData.role === 'admin') return true;
  if (userData.rank === '대표') return true;
  if (userData.custom_permissions?.canViewAllPayroll === true) return true;
  return false;
}
