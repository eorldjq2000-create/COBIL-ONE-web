export async function executeImmediateUpgradePayment({
  newPaymentId,
  billingKey,
  targetPlanType,
  finalAmount,
  uid,
  portoneSecret,
}: {
  newPaymentId: string;
  billingKey: string;
  targetPlanType: string;
  finalAmount: number;
  uid: string;
  portoneSecret: string;
}): Promise<{ success?: boolean; error?: string }> {
  const paymentResponse = await fetch(`https://api.portone.io/payments/${newPaymentId}/billing-key`, {
    method: 'POST',
    headers: {
      'Authorization': `PortOne ${portoneSecret}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      billingKey: billingKey,
      orderName: `코빌원 ${targetPlanType} 즉시 업그레이드`,
      amount: { total: finalAmount },
      currency: 'KRW',
      customer: { id: uid }
    }),
    signal: AbortSignal.timeout(10000)
  });

  if (!paymentResponse.ok) {
    const errorData = await paymentResponse.json();
    console.error('PortOne Upgrade Payment Error:', errorData);
    return { error: `결제 실패: ${errorData.message || '알 수 없는 오류'}` };
  }

  const paymentData = await paymentResponse.json();
  const actualPayment = paymentData.payment || paymentData;

  const isSuccess = actualPayment.status === 'PAID' || !!actualPayment.paidAt || !!actualPayment.pgTxId;
  if (!isSuccess) {
    const failureReason = actualPayment.failure?.message || actualPayment.failure?.reason || '승인 거절';
    return { error: `결제 승인 실패: ${failureReason}` };
  }

  return { success: true };
}

export async function revokeOldPortOneSchedules(billingKey: string, portoneSecret: string): Promise<void> {
  try {
    const scheduleFetchRes = await fetch(`https://api.portone.io/payment-schedules?billingKey=${billingKey}`, {
      headers: { 'Authorization': `PortOne ${portoneSecret}` },
      signal: AbortSignal.timeout(10000)
    });
    if (scheduleFetchRes.ok) {
      const scheduleData = await scheduleFetchRes.json();
      const scheduleIds = (scheduleData.items || []).map((item: any) => item.scheduleId || item.id);
      if (scheduleIds.length > 0) {
        await fetch(`https://api.portone.io/payment-schedules`, {
          method: 'DELETE',
          headers: {
            'Authorization': `PortOne ${portoneSecret}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            billingKey: billingKey,
            scheduleIds: scheduleIds
          }),
          signal: AbortSignal.timeout(10000)
        });
      }
    }
  } catch (scheduleError) {
    console.error('Failed to revoke old schedules:', scheduleError);
  }
}

export async function schedulePortOneNextRenewal({
  nextPaymentId,
  billingKey,
  newPlanType,
  monthlyPrice,
  uid,
  endDate,
  portoneSecret,
}: {
  nextPaymentId: string;
  billingKey: string;
  newPlanType: string;
  monthlyPrice: number;
  uid: string;
  endDate: Date;
  portoneSecret: string;
}): Promise<void> {
  try {
    await fetch(`https://api.portone.io/payments/${nextPaymentId}/schedule`, {
      method: 'POST',
      headers: {
        'Authorization': `PortOne ${portoneSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        payment: {
          billingKey: billingKey,
          orderName: `코빌원 ${newPlanType} 월간 정기구독 (자동연장)`,
          amount: { total: monthlyPrice },
          currency: 'KRW',
          customer: { id: uid }
        },
        timeToPay: endDate.toISOString()
      }),
      signal: AbortSignal.timeout(10000)
    });
  } catch (err) {
    console.error('Failed to schedule next payment in upgrade:', err);
  }
}
