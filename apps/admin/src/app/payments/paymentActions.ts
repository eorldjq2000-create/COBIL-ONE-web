import { auth } from '@/lib/firebase';
import { logAdminAction } from '@/lib/auditLogger';
import { exportToCsv } from '@/lib/exportCsv';

export async function processRefund(
  paymentId: string,
  userId: string,
  currentUser: any
): Promise<boolean> {
  if (!confirm('이 결제 건을 [취소/환불] 처리하시겠습니까?\n해당 유저의 유료 구독 상태도 즉시 만료(Expired) 처리됩니다.')) {
    return false;
  }

  try {
    const token = await currentUser?.getIdToken();
    if (!token) {
      alert('인증 토큰을 찾을 수 없습니다.');
      return false;
    }

    const response = await fetch('/api/admin/refund', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ paymentId }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || '환불 처리에 실패했습니다.');
    }

    await logAdminAction('REFUND_PAYMENT', paymentId, `결제 환불 처리 및 ${userId} 유저 구독 만료`);
    alert('환불 처리가 완료되었으며 유저의 구독 상태가 강등되었습니다.');
    return true;
  } catch (error: any) {
    console.error('Refund failed', error);
    alert(error.message || '오류가 발생했습니다.');
    return false;
  }
}

export async function processExtendSubscription(
  payment: any,
  days: number
): Promise<boolean> {
  const targetUid = payment.user_id ?? payment.uid;
  if (!targetUid) {
    alert('이 결제 건에 연결된 사용자 정보가 없습니다.');
    return false;
  }
  if (!confirm(`이 결제 건을 기준으로 해당 유저의 유료 구독을 +${days}일 임의 연장하시겠습니까?`)) {
    return false;
  }

  try {
    const token = await auth.currentUser?.getIdToken();
    const res = await fetch('/api/subscriptions/extend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ uid: targetUid, daysToAdd: days })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '연장 처리에 실패했습니다.');

    await logAdminAction('EXTEND_SUBSCRIPTION', payment.payment_id || payment.id, `${targetUid} 유저 구독 기간 ${days}일 연장`);
    alert(`${days}일 연장 처리가 완료되었습니다.`);
    return true;
  } catch (error: any) {
    console.error('Extension failed', error);
    alert(error.message || '연장 처리 중 오류가 발생했습니다.');
    return false;
  }
}

export function exportPaymentsCsv(filteredPayments: any[]): void {
  const headers = ['id', 'payment_id', 'purchase_token', 'user_id', 'amount', 'status', 'created_at'];
  exportToCsv('payments_export.csv', filteredPayments, headers);
}
