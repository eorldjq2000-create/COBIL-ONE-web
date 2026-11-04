export interface FailureEntry {
  at: number;
  code: string;
  route: string;
}

export interface RecordIntegrationFailureDeps {
  db?: any;
  now?: () => number;
}

export const MAX_RECENT_FAILURES = 20;
const RATE_LIMIT_MS = 60 * 1000;

const lastRecordedByProvider = new Map<string, number>();

export function resetFailureRateLimitCache(): void {
  lastRecordedByProvider.clear();
}

/**
 * 고객앱 공통 연동 실패 기록 헬퍼 (SPEC §2)
 * - 공급자당 1분 1회 레이트리밋
 * - 최근 20건 실패 유지 (FIFO append)
 * - 본 요청에 어떠한 영향도 주지 않음 (모든 오류 안전 흡수)
 */
export async function recordIntegrationFailure(
  provider: string,
  code: string,
  route: string,
  deps?: RecordIntegrationFailureDeps
): Promise<void> {
  try {
    if (!provider || typeof provider !== 'string') return;
    const cleanProvider = provider.trim().toLowerCase();
    if (!cleanProvider) return;

    const nowFn = deps?.now ?? Date.now;
    const now = nowFn();

    const lastTime = lastRecordedByProvider.get(cleanProvider) ?? 0;
    if (now - lastTime < RATE_LIMIT_MS) {
      return;
    }
    lastRecordedByProvider.set(cleanProvider, now);

    let db = deps?.db;
    if (!db) {
      const { getAdminDb } = await import('@/lib/firebase-admin');
      db = getAdminDb();
    }
    if (!db) return;

    const cleanCode = String(code || 'UNKNOWN').slice(0, 100);
    const cleanRoute = String(route || 'UNKNOWN').slice(0, 150);

    const docRef = db.collection('IntegrationHealth').doc(cleanProvider);

    await db.runTransaction(async (tx: any) => {
      const snap = await tx.get(docRef);
      const data = snap.exists ? snap.data() || {} : {};
      const existing: FailureEntry[] = Array.isArray(data.recent_failures)
        ? data.recent_failures
        : [];

      const newEntry: FailureEntry = {
        at: now,
        code: cleanCode,
        route: cleanRoute,
      };

      const updatedFailures = [...existing.slice(-(MAX_RECENT_FAILURES - 1)), newEntry];

      tx.set(
        docRef,
        {
          provider: cleanProvider,
          last_failure_at: now,
          last_failure_code: cleanCode,
          recent_failures: updatedFailures,
          updated_at: now,
        },
        { merge: true }
      );
    });
  } catch {
    // 본 요청 보호: 실패 기록 중 DB 통신 실패 등 어떤 예외도 상위로 전파하지 않음
  }
}
