import { createHash } from 'crypto';

export interface BucketKeySpec {
  key: string;
  limit: number;
  windowSec: number;
}

export type CheckBucketsResult =
  | { ok: true }
  | { ok: false; code: 'RATE_LIMITED'; key: string }
  | { ok: false; code: 'RATE_LIMIT_BUSY' };

export interface BucketInfo {
  docId: string;
  windowStartSec: number;
  expiresAt: Date;
}

export interface CheckBucketsOptions {
  jitter?: number;
}

/**
 * 버킷 문서 ID 및 메타데이터 계산
 * - 문서 ID = sha256(key) 앞 32자 + '_' + 창 시작 epoch 초
 * - expires_at = 창 끝 + 86400초 (1일)
 * - 원문 키는 문서 ID나 필드에 절대 저장하지 않음
 */
export function getBucketInfo(key: string, windowSec: number, nowMs: number): BucketInfo {
  const hash = createHash('sha256').update(key).digest('hex').slice(0, 32);
  const windowMs = windowSec * 1000;
  const windowStartSec = Math.floor(nowMs / windowMs) * windowSec;
  const docId = `${hash}_${windowStartSec}`;
  const expiresAt = new Date((windowStartSec + windowSec + 86400) * 1000);
  return { docId, windowStartSec, expiresAt };
}

export function getBucketDocId(key: string, windowSec: number, nowMs: number): string {
  return getBucketInfo(key, windowSec, nowMs).docId;
}

function isAbortedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const e = err as { code?: unknown; status?: unknown; message?: unknown };
  if (e.code === 10 || e.code === '10' || e.status === 10 || e.status === '10') {
    return true;
  }
  const codeStr = String(e.code ?? '').toLowerCase();
  if (codeStr === 'aborted' || codeStr.includes('aborted')) {
    return true;
  }
  const msgStr = String(e.message ?? '').toLowerCase();
  if (
    msgStr.includes('aborted') ||
    msgStr.includes('contention') ||
    msgStr.includes('retry attempts')
  ) {
    return true;
  }
  return false;
}

/**
 * 키 묶음을 단일 트랜잭션에서 전부-또는-없음으로 검사 및 증가
 */
export async function checkBucketsInTx(
  db: any,
  keys: BucketKeySpec[],
  nowMs: number,
  opts?: CheckBucketsOptions
): Promise<CheckBucketsResult> {
  if (keys.length === 0) {
    return { ok: true };
  }

  const jitterMs =
    opts?.jitter !== undefined ? opts.jitter : Math.random() * 25;
  if (jitterMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, jitterMs));
  }

  const runLogic = async (tx: any) => {
    const targets = keys.map((k) => {
      const { docId, expiresAt } = getBucketInfo(k.key, k.windowSec, nowMs);
      const ref = db.collection('RateLimitBuckets').doc(docId);
      return { k, docId, expiresAt, ref };
    });

    // 1. 모든 읽기를 먼저 수행 (StrictTransaction 규칙 준수)
    const snapshots: any[] = [];
    for (const target of targets) {
      snapshots.push(await tx.get(target.ref));
    }

    // 2. 한도 검증: 하나라도 한도 이상이면 쓰기 0 으로 즉시 거부
    for (let i = 0; i < targets.length; i++) {
      const snap = snapshots[i];
      const count = snap && snap.exists ? (snap.data()?.count ?? 0) : 0;
      if (count >= targets[i].k.limit) {
        return { ok: false as const, code: 'RATE_LIMITED' as const, key: targets[i].k.key };
      }
    }

    // 3. 전부 통과한 경우에만 모든 버킷 +1 쓰기
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const snap = snapshots[i];
      const count = snap && snap.exists ? (snap.data()?.count ?? 0) : 0;
      tx.set(target.ref, {
        count: count + 1,
        limit: target.k.limit,
        expires_at: target.expiresAt,
      });
    }

    return { ok: true as const };
  };

  try {
    return await db.runTransaction(runLogic, { maxAttempts: 10 });
  } catch (err: any) {
    if (isAbortedError(err)) {
      return { ok: false, code: 'RATE_LIMIT_BUSY' };
    }
    throw err;
  }
}
