import { createHash } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';

/**
 * KST 날짜 (YYYY-MM-DD)의 시작 시각(epoch 초)을 반환
 */
export function getCompanyDayStartEpochSec(dayKst: string): number {
  const parsed = new Date(`${dayKst}T00:00:00+09:00`).getTime();
  if (!Number.isNaN(parsed)) {
    return Math.floor(parsed / 1000);
  }
  return 0;
}

/**
 * 회사 하루 카운터 샤드 문서 ID 생성
 * - 컬렉션: RateLimitBuckets
 * - ID 형식: sha256(drv:otp:cc:{cc}) 앞 32자 + '_' + 창시작(epoch초) + '_s' + {0..9}
 * - 회사코드 원문은 문서 ID에 포함되지 않음
 */
export function getCompanyDayShardDocId(cc: string, dayKst: string, shardIndex: number): string {
  const key = `drv:otp:cc:${cc}`;
  const hash = createHash('sha256').update(key).digest('hex').slice(0, 32);
  const startSec = getCompanyDayStartEpochSec(dayKst);
  return `${hash}_${startSec}_s${shardIndex}`;
}

/**
 * 회사 하루 카운터 샤드 10개의 합계를 트랜잭션 밖에서 조회
 */
export async function readCompanyDayShards(
  db: any,
  cc: string,
  dayKst: string
): Promise<number> {
  const refs = Array.from({ length: 10 }, (_, i) =>
    db.collection('RateLimitBuckets').doc(getCompanyDayShardDocId(cc, dayKst, i))
  );

  let snaps: any[];
  if (db.getAll) {
    snaps = await db.getAll(...refs);
  } else {
    snaps = await Promise.all(refs.map((r: any) => r.get()));
  }

  let total = 0;
  for (const snap of snaps) {
    if (snap && snap.exists) {
      total += snap.data()?.count ?? 0;
    }
  }
  return total;
}

/**
 * 묶음 판정 통과 후 무작위 샤드 1개에 FieldValue.increment(1) 수행 (근사)
 */
export async function incrementRandomShard(
  db: any,
  cc: string,
  dayKst: string,
  rand: () => number = Math.random
): Promise<void> {
  const rawIdx = Math.floor(rand() * 10);
  const shardIndex = Math.max(0, Math.min(9, rawIdx));
  const docId = getCompanyDayShardDocId(cc, dayKst, shardIndex);
  const ref = db.collection('RateLimitBuckets').doc(docId);
  const startSec = getCompanyDayStartEpochSec(dayKst);
  const expiresAt = new Date((startSec + 86400 + 86400) * 1000);

  await ref.set(
    {
      count: FieldValue.increment(1),
      expires_at: expiresAt,
    },
    { merge: true }
  );
}
