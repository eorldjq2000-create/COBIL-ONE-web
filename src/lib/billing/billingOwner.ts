export function isBillingOwner(uid: string, userData: any): boolean {
  if (!userData) return false;
  if (userData.role === 'master') return true;
  if (userData.role === 'personal' && userData.company_code === uid) return true;
  return false;
}
