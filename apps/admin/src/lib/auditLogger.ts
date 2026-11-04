import { auth } from '@/lib/firebase';
import { toast } from 'sonner';

/**
 * Logs an action performed by an admin via server-side Admin SDK API.
 * Admin identity (uid/email) is verified from the Bearer token on the server.
 * 
 * @param actionType The type of action (e.g., 'PROMOTE_ADMIN', 'REFUND_PAYMENT')
 * @param targetId The ID of the affected resource (User UID, Company Code, etc.)
 * @param details Additional details about the action
 */
export async function logAdminAction(
  actionType: string,
  targetId: string,
  details: string
): Promise<void> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) {
      console.error('Failed to log admin action: No authenticated token available.');
      toast.error('작업은 완료됐으나 감사 기록에 실패했습니다');
      return;
    }

    const response = await fetch('/api/admin/audit-log', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        actionType,
        targetId,
        details,
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      console.error('Audit log server API error:', err);
      toast.error('작업은 완료됐으나 감사 기록에 실패했습니다');
    }
  } catch (error) {
    console.error('Failed to write admin log:', error);
    toast.error('작업은 완료됐으나 감사 기록에 실패했습니다');
  }
}
