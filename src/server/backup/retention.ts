const KST_OFFSET_HOURS = 9;

export function parseBackupKeyDate(key: string): Date | null {
  // 패턴 1: 2026-10-09T11-59-59 (선택적 Z 또는 +09:00)
  const isoMatch = key.match(/(\d{4})[-/](\d{2})[-/](\d{2})T(\d{2})[-:](\d{2})[-:](\d{2})(Z|[+-]\d{2}:?\d{2})?/i);
  if (isoMatch) {
    const [, y, m, d, hh, mm, ss, tz] = isoMatch;
    if (tz) {
      return new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}${tz}`);
    }
    // 타임존 표시가 없으면 기본 KST(+09:00)로 간주
    return new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}+09:00`);
  }

  // 패턴 2: 20261009_115959
  const compactMatch = key.match(/(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/);
  if (compactMatch) {
    const [, y, m, d, hh, mm, ss] = compactMatch;
    return new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}+09:00`);
  }

  return null;
}

export function filterExpiredBackupKeys(
  keys: string[],
  now: Date = new Date(),
  retentionDays = 30
): string[] {
  const retentionMs = retentionDays * 24 * 60 * 60 * 1000;
  const cutoffTime = now.getTime() - retentionMs;

  const expired: string[] = [];
  for (const key of keys) {
    const keyDate = parseBackupKeyDate(key);
    if (!keyDate || isNaN(keyDate.getTime())) {
      continue;
    }
    // 경계 조건: 정확히 30일 초과(또는 경계 시점 이전)인 경우 삭제 대상으로 선정
    if (keyDate.getTime() < cutoffTime) {
      expired.push(key);
    }
  }
  return expired;
}

export function generateBackupKey(date: Date = new Date(), runId?: string): string {
  // KST 기준으로 포맷팅
  const kstTime = new Date(date.getTime() + KST_OFFSET_HOURS * 60 * 60 * 1000);
  const y = kstTime.getUTCFullYear();
  const m = String(kstTime.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kstTime.getUTCDate()).padStart(2, '0');
  const hh = String(kstTime.getUTCHours()).padStart(2, '0');
  const mm = String(kstTime.getUTCMinutes()).padStart(2, '0');
  const ss = String(kstTime.getUTCSeconds()).padStart(2, '0');

  if (runId && !/^[a-f\d-]{36}$/i.test(runId)) throw new Error('Invalid backup run identifier');
  return `backups/${y}/${m}/${y}-${m}-${d}T${hh}-${mm}-${ss}${runId ? `_${runId}` : ''}.pgdump.enc`;
}

export async function pruneBackups(storageDir?: string, now = new Date()): Promise<number> {
  const { resolveStore } = await import('./storeHelper');
  const store = resolveStore(storageDir, true);
  let deleted = 0;
  for await (const key of store.keys()) {
    if (!/^backups\/\d{4}\/\d{2}\/[^/]+\.pgdump\.enc(?:\.manifest\.json|\.restore-[a-f\d-]+\.json)?$/.test(key)) continue;
    if (!filterExpiredBackupKeys([key], now, 30).length) continue;
    await store.delete(key);
    deleted++;
  }
  return deleted;
}
