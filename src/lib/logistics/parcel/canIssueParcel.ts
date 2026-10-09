import type { Firestore } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';

export interface CanIssueParcelActor {
  uid: string;
  company_code: string;
  userData: {
    role?: string;
    [key: string]: unknown;
  };
}

export async function canIssueParcel(
  actor: CanIssueParcelActor,
  db: Firestore | FirebaseFirestore.Firestore
): Promise<boolean> {
  const role = actor.userData?.role;
  if (role === 'master' || role === 'admin') {
    return true;
  }
  if (role === 'viewer') {
    return false;
  }

  try {
    return await checkWritePermission(
      actor.uid,
      actor.company_code,
      'canManageWarehouse',
      db as FirebaseFirestore.Firestore
    );
  } catch {
    return false;
  }
}
