import { toKSTDateString } from '@/lib/payroll/statutoryRates';
import { getBundledFallback } from './bundledDefaults';
import type { StatutoryKind, StatutoryCacheEntry, StatutoryVersionDoc } from './types';

const CACHE_TTL_MS = 10 * 60 * 1000; // 10분 메모리 캐시
const cache = new Map<string, StatutoryCacheEntry>();

export function clearStatutoryRatesCache(): void {
  cache.clear();
}

async function getAdminDbInstance(): Promise<any> {
  try {
    const mod = await import('@/lib/firebaseAdmin');
    if (mod && mod.adminDb) return mod.adminDb;
  } catch {
    // fallback
  }
  try {
    const modAdmin = await import('@/lib/firebase-admin');
    if (modAdmin && modAdmin.adminDb) return modAdmin.adminDb;
  } catch {
    // ignore
  }
  return null;
}

/**
 * 법정 요율 및 세액표 조회 함수 (SPEC §3)
 * - 10분 메모리 캐시
 * - Firestore StatutoryRates/{kind}/versions 에서 effective_from <= date 인 최신 버전 조회
 * - 없거나 실패 시 번들 기본값 + 경고 로그 폴백
 */
export async function getStatutoryRates<T = any>(
  kind: StatutoryKind,
  date?: Date | string | null,
  customDb?: any
): Promise<T> {
  const dateStr = toKSTDateString(date);
  const cacheKey = `${kind}_${dateStr}`;
  const now = Date.now();

  const cached = cache.get(cacheKey);
  if (cached && now - cached.cachedAt < CACHE_TTL_MS) {
    return cached.data as T;
  }

  const db = customDb !== undefined ? customDb : await getAdminDbInstance();

  if (db && typeof db.collection === 'function') {
    try {
      const snap = await db
        .collection('StatutoryRates')
        .doc(kind)
        .collection('versions')
        .where('effective_from', '<=', dateStr)
        .orderBy('effective_from', 'desc')
        .limit(1)
        .get();

      if (!snap.empty) {
        const docData = snap.docs[0].data() as StatutoryVersionDoc<T>;
        if (docData && docData.payload !== undefined) {
          cache.set(cacheKey, { data: docData.payload, cachedAt: now });
          return docData.payload;
        }
      }
    } catch {
      console.warn(`[STATUTORY_FALLBACK] Firestore read failed for ${kind} on ${dateStr}, using bundled fallback`);
    }
  }

  // 폴백: 번들 기본값
  console.warn(`[STATUTORY_FALLBACK] Using bundled fallback for ${kind} on ${dateStr}`);
  const fallback = getBundledFallback(kind, dateStr);
  cache.set(cacheKey, { data: fallback, cachedAt: now });
  return fallback as T;
}

export { getBundledFallback };
