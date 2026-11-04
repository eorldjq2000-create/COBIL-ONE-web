import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

let cachedRedis: Redis | null = null;
let cachedUrl: string | undefined = undefined;
let cachedToken: string | undefined = undefined;

export function getRedis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    cachedRedis = null;
    cachedUrl = undefined;
    cachedToken = undefined;
    return null;
  }
  if (cachedRedis && cachedUrl === url && cachedToken === token) {
    return cachedRedis;
  }
  cachedUrl = url;
  cachedToken = token;
  cachedRedis = new Redis({ url, token });
  return cachedRedis;
}

// Memory fallback store for non-production environments
const inMemoryStore = new Map<string, { count: number; resetAt: number }>();

export function clearInMemoryStore(): void {
  inMemoryStore.clear();
}

function checkInMemory(key: string, limit: number, windowSeconds: number) {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const record = inMemoryStore.get(key);

  if (!record || now > record.resetAt) {
    const resetAt = now + windowMs;
    inMemoryStore.set(key, { count: 1, resetAt });
    return { success: true, limit, remaining: limit - 1, reset: resetAt };
  }

  if (record.count >= limit) {
    return { success: false, limit, remaining: 0, reset: record.resetAt };
  }

  record.count += 1;
  return { success: true, limit, remaining: limit - record.count, reset: record.resetAt };
}

export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{ success: boolean; limit: number; remaining: number; reset: number }> {
  const isProduction = process.env.VERCEL_ENV === 'production';
  const redis = getRedis();

  if (!redis) {
    if (isProduction) {
      console.warn(`[RateLimit] UPSTASH_REDIS_REST_* environment variables missing in production. Fail-closed: rejecting request for key ${key}.`);
      return { success: false, limit, remaining: 0, reset: Date.now() + windowSeconds * 1000 };
    }
    return checkInMemory(key, limit, windowSeconds);
  }

  try {
    const ratelimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
      analytics: false,
    });
    const result = await ratelimit.limit(key);
    return {
      success: result.success,
      limit: result.limit,
      remaining: result.remaining,
      reset: result.reset,
    };
  } catch (err) {
    console.error('[RateLimit Redis Error]:', err);
    if (isProduction) {
      return { success: false, limit, remaining: 0, reset: Date.now() + windowSeconds * 1000 };
    }
    return checkInMemory(key, limit, windowSeconds);
  }
}
