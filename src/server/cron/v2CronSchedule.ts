export const V2_CRON_SCHEDULE: Readonly<Record<string, readonly string[]>> = {
  // 매분 (KST/UTC 공통): 실시간 신호 전달 라우트 호출
  '* * * * *': ['/api/v2/cron/realtime-dispatch'],

  // 매 10분: 결제 대사 (RECONCILE_MIN_AGE_MINUTES = 10분)
  '*/10 * * * *': ['/api/v2/cron/payment-reconcile'],

  // 매일 UTC 02:30 (KST 11:30): 환율 고시 반영 및 일일 갱신/만료/백필
  '30 2 * * *': [
    '/api/v2/cron/fx-collect',
    '/api/v2/cron/subscription-renewal',
    '/api/v2/cron/token-lot-expiry',
    '/api/v2/cron/module-backfill',
    '/api/v2/cron/leave-accrual',
  ],
};

export async function runV2Cron(
  cron: string,
  baseUrl: string,
  secret: string,
  fetchImpl: (
    url: string,
    init: { method: string; headers: Record<string, string> }
  ) => Promise<{ status: number }>
): Promise<Array<{ path: string; status: number }>> {
  if (secret === '' || !baseUrl.startsWith('https://')) {
    throw new Error('예약 실행 설정이 없습니다');
  }

  const paths = V2_CRON_SCHEDULE[cron];
  if (!paths) {
    throw new Error('알 수 없는 예약 식: ' + cron);
  }

  const cleanBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  const results: Array<{ path: string; status: number }> = [];

  for (const path of paths) {
    try {
      const res = await fetchImpl(cleanBase + path, {
        method: 'POST',
        headers: { 'x-cron-secret': secret },
      });
      results.push({ path, status: res.status });
    } catch {
      results.push({ path, status: 0 });
    }
  }

  const failures = results.filter((r) => r.status < 200 || r.status >= 300);
  if (failures.length > 0) {
    const details = failures.map((f) => `${f.path}=${f.status}`).join(', ');
    throw new Error('예약 실행 실패: ' + details);
  }

  return results;
}
