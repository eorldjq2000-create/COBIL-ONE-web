/**
 * adminCount.ts
 * 활성 대표·관리자 수 카운트 및 검증 (§11 L2 / D17)
 */

export function isUserActiveAdmin(userData: any): boolean {
  if (!userData || typeof userData !== 'object') return false;
  if (userData.status === 'WITHDRAWN' || userData.is_withdrawn === true) return false;
  if (userData.is_approved === false) return false;
  return userData.role === 'master' || userData.role === 'admin';
}

export async function countActiveAdmins(
  db: any,
  company_code: string,
  tx?: any
): Promise<number> {
  if (!db || !company_code) return 0;

  const usersQuery = db.collection('Users').where('company_code', '==', company_code);
  const snap = tx ? await tx.get(usersQuery) : await usersQuery.get();

  let count = 0;
  for (const doc of snap.docs || []) {
    const data = typeof doc.data === 'function' ? doc.data() : doc.data;
    if (isUserActiveAdmin(data)) {
      count++;
    }
  }

  return count;
}
