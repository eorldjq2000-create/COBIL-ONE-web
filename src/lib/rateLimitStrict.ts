import { Redis } from '@upstash/redis';
import { checkBucketsInTx, type BucketKeySpec } from './rateLimitFirestore';
import { readCompanyDayShards, incrementRandomShard } from './rateLimitShards';

export const LUA_STRICT_RATE_LIMIT = `
local pass = true
for i = 1, #KEYS do
  local current = tonumber(redis.call('GET', KEYS[i]) or '0')
  local limit = tonumber(ARGV[i])
  if current >= limit then
    pass = false
    break
  end
end
if not pass then
  return 0
end
for i = 1, #KEYS do
  local windowMs = tonumber(ARGV[#KEYS + i])
  local val = redis.call('INCR', KEYS[i])
  local ttl = redis.call('PTTL', KEYS[i])
  if val == 1 or ttl < 0 then
    redis.call('PEXPIRE', KEYS[i], windowMs)
  end
end
return 1
`;

export interface StrictKeySpec {
  key: string;
  limit: number;
  windowSec: number;
}

export interface StrictRateLimitOptions {
  companyDayKey?: {
    cc: string;
    dayKst: string;
    limit: number;
  };
  nowMs?: number;
  jitter?: number;
  redis?: any;
  db?: any;
}

export interface StrictRateLimitResult {
  allowed: boolean;
  code?: 'RATE_LIMITED' | 'RATE_LIMIT_BUSY';
  retryAfterSec?: number;
  key?: string;
}

let strictRedisInstance: Redis | null | undefined = undefined;

/**
 * rateLimit.ts 방식으로 UPSTASH_REDIS_REST_* 환경변수에서 Redis 클라이언트 생성
 */
export function getStrictRedis(): Redis | null {
  if (strictRedisInstance !== undefined) {
    return strictRedisInstance;
  }
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    strictRedisInstance = new Redis({ url, token });
  } else {
    strictRedisInstance = null;
  }
  return strictRedisInstance;
}

/**
 * 기사 API 키 묶음 요청 횟수 제한 (전부-또는-없음)
 */
export async function checkRateLimitStrict(
  keys: StrictKeySpec[],
  opts?: StrictRateLimitOptions
): Promise<StrictRateLimitResult> {
  const nowMs = opts?.nowMs ?? Date.now();
  const db = opts?.db;

  // 1. 회사 하루 키 검증 (② 순서: 묶음 판정 전 샤드 10개 합 조회)
  if (opts?.companyDayKey) {
    if (!db) {
      return { allowed: false, code: 'RATE_LIMIT_BUSY', retryAfterSec: 2 };
    }
    const shardSum = await readCompanyDayShards(db, opts.companyDayKey.cc, opts.companyDayKey.dayKst);
    if (shardSum >= opts.companyDayKey.limit) {
      return { allowed: false, code: 'RATE_LIMITED' };
    }
  }

  // 묶음에 검사할 키가 없는 경우
  if (keys.length === 0) {
    if (opts?.companyDayKey && db) {
      await incrementRandomShard(db, opts.companyDayKey.cc, opts.companyDayKey.dayKst);
    }
    return { allowed: true };
  }

  // 2. Upstash Redis 경로 (Lua 1회 평가)
  const redisClient = opts && opts.redis !== undefined ? opts.redis : getStrictRedis();
  if (redisClient) {
    try {
      const keyNames = keys.map((k) => k.key);
      const limits = keys.map((k) => k.limit);
      const windows = keys.map((k) => k.windowSec * 1000);
      const args = [...limits, ...windows];

      const res = await redisClient.eval(LUA_STRICT_RATE_LIMIT, keyNames, args);
      if (res === 1 || res === '1' || res === true) {
        if (opts?.companyDayKey && db) {
          await incrementRandomShard(db, opts.companyDayKey.cc, opts.companyDayKey.dayKst);
        }
        return { allowed: true };
      }
      return { allowed: false, code: 'RATE_LIMITED' };
    } catch (_redisErr) {
      // Redis 예외 발생 시 Firestore 대체 경로로 전환
    }
  }

  // 3. Firestore 대체 경로 (단일 트랜잭션 전부-또는-없음)
  if (!db) {
    return { allowed: false, code: 'RATE_LIMIT_BUSY', retryAfterSec: 2 };
  }

  const bucketKeys: BucketKeySpec[] = keys.map((k) => ({
    key: k.key,
    limit: k.limit,
    windowSec: k.windowSec,
  }));

  const fsRes = await checkBucketsInTx(db, bucketKeys, nowMs, { jitter: opts?.jitter });
  if (!fsRes.ok) {
    if (fsRes.code === 'RATE_LIMIT_BUSY') {
      return { allowed: false, code: 'RATE_LIMIT_BUSY', retryAfterSec: 2 };
    }
    return { allowed: false, code: 'RATE_LIMITED', key: fsRes.key };
  }

  // 묶음 통과 후 무작위 샤드 1개 증가
  if (opts?.companyDayKey) {
    await incrementRandomShard(db, opts.companyDayKey.cc, opts.companyDayKey.dayKst);
  }

  return { allowed: true };
}
