import { toast } from 'sonner';
import { v2Fetch } from '@/lib/v2/client';
import { ViewScreenId, DownloadScreenId } from '@/lib/audit/accessLogScope';

export interface PiiViewOptions {
  ids?: string[];
  q?: string;
}

export interface PiiDownloadOptions {
  ids?: string[];
  count?: number;
  q?: string;
}

const ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
const VIEW_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const viewCache = new Map<string, number>();

export function _resetViewCacheForTest(): void {
  viewCache.clear();
}

function sanitizeIds(ids?: string[]): string[] {
  if (!Array.isArray(ids)) return [];
  return ids
    .filter((id): id is string => typeof id === 'string' && ID_REGEX.test(id))
    .slice(0, 50);
}

/**
 * 개인정보 화면 조회 신호 전송 (실패 무시, 10분 중복 제거)
 */
export async function logPiiView(
  screen: ViewScreenId,
  options: PiiViewOptions = {}
): Promise<void> {
  try {
    const sanitizedIds = sanitizeIds(options.ids);
    const cacheKey = `${screen}:${sanitizedIds.join(',')}`;
    const now = Date.now();
    const lastTime = viewCache.get(cacheKey);
    if (lastTime && now - lastTime < VIEW_CACHE_TTL_MS) {
      return;
    }
    viewCache.set(cacheKey, now);

    const payload: Record<string, unknown> = {
      kind: 'VIEW',
      screen,
      ids: sanitizedIds,
    };
    if (options.q) {
      payload.q = String(options.q).slice(0, 200);
    }

    await v2Fetch('/api/v2/operations/access-logs/client-events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // 실패를 삼킨다 (화면 동작 영향 0, 토스트 0회)
  }
}

/**
 * 개인정보 다운로드 신호 전송 (성공 시 true, 실패 시 토스트 후 false)
 */
export async function logPiiDownload(
  screen: DownloadScreenId,
  options: PiiDownloadOptions = {}
): Promise<boolean> {
  try {
    const sanitizedIds = sanitizeIds(options.ids);
    const payload: Record<string, unknown> = {
      kind: 'DOWNLOAD',
      screen,
      ids: sanitizedIds,
    };
    if (typeof options.count === 'number' && Number.isInteger(options.count) && options.count >= 0) {
      payload.count = options.count;
    }
    if (options.q) {
      payload.q = String(options.q).slice(0, 200);
    }

    await v2Fetch('/api/v2/operations/access-logs/client-events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return true;
  } catch {
    // 네트워크 오류 등 실패 시 false 처리
  }

  toast.error('다운로드 기록을 남기지 못해 다운로드를 중단했습니다. 잠시 후 다시 시도해 주세요.');
  return false;
}
