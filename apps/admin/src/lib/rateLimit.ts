/**
 * 인메모리 저장소. 서버리스에서는 인스턴스별로 흩어지므로 실효가 제한적이다.
 * Redis 를 붙이면 이 파일만 교체하면 된다.
 */

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const inMemoryStore = new Map<string, RateLimitRecord>();
let invocationCount = 0;

/**
 * 만료된 항목 주기적 정리 (호출 1000번마다 1회 실행)
 */
function cleanupExpiredEntries(now: number): void {
  for (const [key, record] of inMemoryStore.entries()) {
    if (now > record.resetAt) {
      inMemoryStore.delete(key);
    }
  }
}

/**
 * 인메모리 레이트리밋 검사
 * @param key 레이트리밋 고유 식별 키 (예: admin_deploy_rules_{uid})
 * @param limit 윈도 내 허용 최대 요청 수
 * @param windowSeconds 윈도 시간(초 단위)
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{ success: boolean; limit: number; remaining: number; reset: number }> {
  const now = Date.now();
  invocationCount++;

  if (invocationCount % 1000 === 0) {
    cleanupExpiredEntries(now);
  }

  const windowMs = windowSeconds * 1000;
  const record = inMemoryStore.get(key);

  if (!record || now > record.resetAt) {
    const resetAt = now + windowMs;
    inMemoryStore.set(key, { count: 1, resetAt });
    return {
      success: true,
      limit,
      remaining: limit - 1,
      reset: resetAt,
    };
  }

  if (record.count >= limit) {
    return {
      success: false,
      limit,
      remaining: 0,
      reset: record.resetAt,
    };
  }

  record.count += 1;
  return {
    success: true,
    limit,
    remaining: Math.max(0, limit - record.count),
    reset: record.resetAt,
  };
}

/**
 * 테스트 격리용 저장소 리셋 헬퍼
 */
export function _resetRateLimitStore(): void {
  inMemoryStore.clear();
  invocationCount = 0;
}
