import { recordIntegrationFailure } from './integrations/recordIntegrationFailure';

let cachedGeminiKeys: string[] = [];
let lastFetchTime = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Pure function: extracts and normalizes Gemini API keys from global_apis document data.
 * Priority order:
 * 1. gemini_key (string)
 * 2. gemini_api_key (string)
 * 3. gemini_api_keys (string[])
 * 4. gemini ({ key: string, status: string }[]) where status === 'ACTIVE'
 * 
 * Rules:
 * - If gemini_enabled === false -> []
 * - Whitespace trimmed, empty values filtered out, duplicates removed (preserving order).
 */
export function extractGeminiKeys(data: any): string[] {
  if (!data || typeof data !== 'object') {
    return [];
  }

  if (data.gemini_enabled === false) {
    return [];
  }

  const candidates: string[] = [];

  // 1. 정식 gemini_key (문자열)
  if (typeof data.gemini_key === 'string') {
    candidates.push(data.gemini_key);
  }

  // 2. 옛 gemini_api_key (문자열)
  if (typeof data.gemini_api_key === 'string') {
    candidates.push(data.gemini_api_key);
  }

  // 3. 옛 gemini_api_keys (문자열 배열)
  if (Array.isArray(data.gemini_api_keys)) {
    for (const item of data.gemini_api_keys) {
      if (typeof item === 'string') {
        candidates.push(item);
      }
    }
  }

  // 4. 옛 gemini ({ key, status } 배열 중 status 'ACTIVE' 만)
  if (Array.isArray(data.gemini)) {
    for (const item of data.gemini) {
      if (item && typeof item === 'object' && item.status === 'ACTIVE' && typeof item.key === 'string') {
        candidates.push(item.key);
      }
    }
  }

  // 공백 제거·빈 값 제거·중복 제거 (순서 보존)
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawKey of candidates) {
    const trimmed = rawKey.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }

  return result;
}

/**
 * Reads system_config/global_apis using adminDb and applies extractGeminiKeys.
 * In-memory 5-minute cache is maintained to reduce unnecessary Firestore reads.
 */
export async function getGeminiKeys(adminDb?: any, options?: { bypassCache?: boolean }): Promise<string[]> {
  const now = Date.now();
  if (!options?.bypassCache && cachedGeminiKeys.length > 0 && now - lastFetchTime < CACHE_TTL_MS) {
    return cachedGeminiKeys;
  }

  let db = adminDb;
  if (!db) {
    const { getAdminDb } = await import('@/lib/firebase-admin');
    db = getAdminDb();
  }

  if (!db) {
    return [];
  }

  const snap = await db.collection('system_config').doc('global_apis').get();
  if (!snap || !snap.exists) { void recordIntegrationFailure('gemini', 'CONFIG_MISSING', 'geminiKeys');
    return [];
  }

  const data = typeof snap.data === 'function' ? snap.data() : snap.data;
  const keys = extractGeminiKeys(data);
  cachedGeminiKeys = keys;
  lastFetchTime = now;
  return keys;
}

/**
 * Helper to clear in-memory cache (for testing / reset).
 */
export function resetGeminiKeysCache(): void {
  cachedGeminiKeys = [];
  lastFetchTime = 0;
}
