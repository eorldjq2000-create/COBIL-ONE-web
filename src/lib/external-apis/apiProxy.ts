/**
 * COBIL-ONE Enterprise External API Proxy & Resiliency Middleware
 * Features: Circuit Breaker, Stale-While-Revalidate (SWR) Caching, Throttling & Fallback Engine
 */

export type SyncStatus = 'SYNCED' | 'DELAYED_FALLBACK' | 'MOCK_ACTIVE' | 'CIRCUIT_OPEN';

export interface ApiResponseContainer<T> {
  success: boolean;
  data: T;
  syncStatus: SyncStatus;
  message?: string;
  cachedAt?: string;
  isFallback?: boolean;
}

interface CacheItem<T> {
  data: T;
  timestamp: number;
  ttlMs: number;
}

enum CircuitState {
  CLOSED,
  OPEN,
  HALF_OPEN,
}

interface CircuitBreakerState {
  state: CircuitState;
  failureCount: number;
  lastFailureTime: number;
}

const cacheStore = new Map<string, CacheItem<unknown>>();
const circuitStore = new Map<string, CircuitBreakerState>();
const lastRequestStore = new Map<string, number>();

const FAILURE_THRESHOLD = 3;
const CIRCUIT_RESET_TIMEOUT_MS = 30000; // 30 seconds
const DEFAULT_TIMEOUT_MS = 5000; // 5 seconds

/**
 * Executes an external fetch with Circuit Breaker, SWR Cache, Throttling, and Fallback.
 */
export async function executeResilientApiCall<T>(params: {
  key: string;
  fetchFn: () => Promise<T>;
  fallbackFn: () => T;
  ttlMs?: number;
  minIntervalMs?: number; // Throttling cooldown
  timeoutMs?: number;
}): Promise<ApiResponseContainer<T>> {
  const {
    key,
    fetchFn,
    fallbackFn,
    ttlMs = 1000 * 60 * 60, // 1 hour default TTL
    minIntervalMs = 500, // 500ms throttle between calls
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = params;

  const now = Date.now();

  // 1. Throttling Check
  const lastCallTime = lastRequestStore.get(key) || 0;
  if (now - lastCallTime < minIntervalMs) {
    const cached = cacheStore.get(key);
    if (cached) {
      return {
        success: true,
        data: cached.data as T,
        syncStatus: 'SYNCED',
        cachedAt: new Date(cached.timestamp).toISOString(),
      };
    }
  }
  lastRequestStore.set(key, now);

  // 2. Circuit Breaker Check
  let circuit = circuitStore.get(key);
  if (!circuit) {
    circuit = { state: CircuitState.CLOSED, failureCount: 0, lastFailureTime: 0 };
    circuitStore.set(key, circuit);
  }

  if (circuit.state === CircuitState.OPEN) {
    if (now - circuit.lastFailureTime > CIRCUIT_RESET_TIMEOUT_MS) {
      circuit.state = CircuitState.HALF_OPEN;
    } else {
      // Circuit is open; try SWR cached data first
      const cached = cacheStore.get(key);
      if (cached) {
        return {
          success: true,
          data: cached.data as T,
          syncStatus: 'DELAYED_FALLBACK',
          message: 'Circuit open. Serving stale cached data.',
          cachedAt: new Date(cached.timestamp).toISOString(),
          isFallback: true,
        };
      }
      return {
        success: true,
        data: fallbackFn(),
        syncStatus: 'CIRCUIT_OPEN',
        message: 'Circuit open. Serving mock fallback.',
        isFallback: true,
      };
    }
  }

  // 3. Execute with Timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const data = await Promise.race([
      fetchFn(),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener('abort', () =>
          reject(new Error(`API call timeout after ${timeoutMs}ms`))
        );
      }),
    ]);

    clearTimeout(timeoutId);

    // Success: reset circuit & update cache
    circuit.failureCount = 0;
    circuit.state = CircuitState.CLOSED;

    cacheStore.set(key, { data, timestamp: now, ttlMs });

    return {
      success: true,
      data,
      syncStatus: 'SYNCED',
      cachedAt: new Date(now).toISOString(),
    };
  } catch (error) {
    clearTimeout(timeoutId);
    console.warn(`[ExternalAPI Proxy Warning] ${key} call failed:`, error instanceof Error ? error.message : error);

    // Update Circuit Breaker
    circuit.failureCount += 1;
    circuit.lastFailureTime = now;
    if (circuit.failureCount >= FAILURE_THRESHOLD) {
      circuit.state = CircuitState.OPEN;
      console.error(`[ExternalAPI Circuit Breaker] Circuit OPEN for endpoint: ${key}`);
    }

    // Try Stale-While-Revalidate (SWR) cache
    const cached = cacheStore.get(key);
    if (cached) {
      return {
        success: true,
        data: cached.data as T,
        syncStatus: 'DELAYED_FALLBACK',
        message: `External API error (${error instanceof Error ? error.message : 'Unknown'}). Serving stale cache.`,
        cachedAt: new Date(cached.timestamp).toISOString(),
        isFallback: true,
      };
    }

    // Return Fallback Data
    return {
      success: true,
      data: fallbackFn(),
      syncStatus: 'MOCK_ACTIVE',
      message: `API Unavailable. Active mock fallback.`,
      isFallback: true,
    };
  }
}
