import { db } from '@/lib/firebase';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';

/**
 * Logs an action performed by an admin.
 * @param adminUid The UID of the admin performing the action
 * @param adminEmail The email of the admin performing the action
 * @param actionType The type of action (e.g., 'PROMOTE_USER', 'REFUND_PAYMENT', 'DELETE_COMPANY')
 * @param targetId The ID of the affected resource (User UID, Company Code, etc.)
 * @param details Additional details about the action
 */
export async function logAdminAction(
  adminUid: string,
  adminEmail: string,
  actionType: string,
  targetId: string,
  details: string
) {
  if (isLocalInstallMode() || !db) return;
  try {
    await addDoc(collection(db, 'AdminLogs'), {
      admin_uid: adminUid,
      admin_email: adminEmail,
      action_type: actionType,
      target_id: targetId,
      details: details,
      created_at: serverTimestamp()
    });
  } catch (error) {
    console.error('Failed to write admin log:', error);
  }
}
