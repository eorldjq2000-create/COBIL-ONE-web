import { createHash } from 'node:crypto';
import { HttpError } from '@/server/http/errors';
import { getLicenseStatus, LicenseClientError, type LicenseStatusResult } from './licenseClient';
import { computeDeviceFingerprint, readLicenseTicket } from './licenseSession';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CACHE_MS = 5 * 60 * 1000;
// 라이선스가 막혀도 열어 둘 쓰기: 코드 등록·좌석 이관, 자기 자료 내보내기(읽기 전용 기간 포함).
const EXEMPT_PREFIXES = ['/api/v2/me/license', '/api/v2/exports', '/api/v2/analytics/export', '/api/v2/documents/hwp/export'];
// ponytail: 프로세스 메모리 캐시(쓸 수 있음 결과만 5분). 서버 프로세스가 여럿이 되면 공유 저장소로 옮긴다.
const writableCache = new Map<string, { user_id: string; until: number }>();

type StatusFn = (params: { ticket?: string; deviceFingerprint?: string; nowMs?: number }) => Promise<LicenseStatusResult>;

export function clearLicenseWriteGuardCache(): void {
  writableCache.clear();
}

function isExempt(pathname: string): boolean {
  return EXEMPT_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function assertLocalLicenseWritable(
  req: Request,
  user_id: string,
  deps: { nowMs?: number; getStatus?: StatusFn } = {},
): Promise<void> {
  if (process.env.COBIL_LOCAL_MODE !== 'true' || !WRITE_METHODS.has(req.method)) return;
  if (isExempt(new URL(req.url).pathname)) return;
  const ticket = readLicenseTicket(req);
  if (!ticket) throw new HttpError(403, 'LICENSE_TICKET_REQUIRED', '라이선스 로그인이 필요합니다. 다시 로그인해 주세요');
  const nowMs = deps.nowMs ?? Date.now();
  const key = createHash('sha256').update(ticket).digest('hex');
  const hit = writableCache.get(key);
  if (hit && hit.until > nowMs && hit.user_id === user_id) return;
  let status: LicenseStatusResult;
  try {
    status = await (deps.getStatus ?? getLicenseStatus)({ ticket, deviceFingerprint: computeDeviceFingerprint(), nowMs });
  } catch (err) {
    writableCache.delete(key);
    if (err instanceof LicenseClientError) throw new HttpError(err.statusCode, err.code, err.publicMessage);
    throw new HttpError(403, 'LICENSE_INVALID', '라이선스를 확인할 수 없습니다');
  }
  if (status.user_id !== user_id) throw new HttpError(403, 'LICENSE_USER_MISMATCH', '로그인한 사용자의 라이선스가 아닙니다');
  if (status.readOnly || !status.active) throw new HttpError(403, 'LICENSE_READ_ONLY', '라이선스가 만료되어 읽기 전용입니다');
  writableCache.set(key, { user_id, until: nowMs + CACHE_MS });
}
