export interface ServiceDeps {
  db?: any;
  env?: Record<string, string | undefined>;
  fetcher?: typeof fetch;
  nowMs?: () => number;
}

export function isPopbillDuplicate(res: { ok: boolean; code?: string; message?: string }): boolean {
  if (res.ok) return false;
  const msg = String(res.message || '');
  const code = String(res.code || '');
  return code === 'DUPLICATE' || code === '-12000005' || msg.includes('중복') || msg.includes('이미');
}

export function cleanUndefined<T extends Record<string, any>>(obj: T): T {
  const result: any = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        result[k] = cleanUndefined(v);
      } else {
        result[k] = v;
      }
    }
  }
  return result;
}
