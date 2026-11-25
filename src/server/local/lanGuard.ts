import { NextResponse, type NextRequest } from 'next/server';

export type LocalRouteGuardResult =
  | { allowed: true }
  | { allowed: false; status: 410; code: 'DISABLED_IN_LOCAL_MODE'; message: string };

function normalizeIp(raw: string): string {
  let ip = raw.trim().split(',')[0]?.trim() ?? '';
  if (!ip) return '';
  if (ip.startsWith('[')) {
    const end = ip.indexOf(']');
    if (end !== -1) ip = ip.slice(1, end);
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.slice(0, ip.lastIndexOf(':'));
  }
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) ip = ip.slice(0, zoneIdx);
  return ip.toLowerCase();
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return false;
  const [a, b] = nums;
  if (a === 127 || a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function isPrivateLanIp(rawIp: string | null | undefined): boolean {
  if (!rawIp) return false;
  const ip = normalizeIp(rawIp);
  if (!ip) return false;
  if (isPrivateIpv4(ip)) return true;
  if (ip === '::1' || ip === '0:0:0:0:0:0:0:1') return true;
  if (ip.startsWith('::ffff:')) {
    return isPrivateIpv4(ip.slice(7));
  }
  if (/^f[cd][0-9a-f]{2}:/.test(ip) || /^fe[89ab][0-9a-f]:/.test(ip)) {
    return true;
  }
  return false;
}

export function evaluateLocalRouteGuard(
  pathname: string,
  env: Record<string, string | undefined> = process.env,
): LocalRouteGuardResult {
  if (env.COBIL_LOCAL_MODE !== 'true') {
    return { allowed: true };
  }
  const clean = pathname.split('?')[0] ?? '/';
  if (clean === '/api/v2/impersonation' || clean.startsWith('/api/v2/impersonation/')) {
    return {
      allowed: false,
      status: 410,
      code: 'DISABLED_IN_LOCAL_MODE',
      message: '로컬 모드에서는 대리 접속 기능을 사용할 수 없습니다',
    };
  }
  if (clean === '/api' || (clean.startsWith('/api/') && clean !== '/api/v2' && !clean.startsWith('/api/v2/'))) {
    return {
      allowed: false,
      status: 410,
      code: 'DISABLED_IN_LOCAL_MODE',
      message: '로컬 모드에서는 레거시 API를 사용할 수 없습니다',
    };
  }
  return { allowed: true };
}

export function extractClientIp(request: NextRequest): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0]?.trim() ?? '';
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  const reqIp = (request as unknown as { ip?: string }).ip;
  if (reqIp) return reqIp;
  const host = request.nextUrl.hostname;
  return host === 'localhost' ? '127.0.0.1' : host;
}

export function enforceLocalProxyGuard(request: NextRequest): NextResponse | null {
  if (process.env.COBIL_LOCAL_MODE !== 'true') return null;

  const clientIp = extractClientIp(request);
  if (!isPrivateLanIp(clientIp)) {
    return NextResponse.json(
      { error: { code: 'LAN_ONLY_ACCESS', message: '사내 LAN 네트워크에서만 접근할 수 있습니다' } },
      { status: 403 },
    );
  }

  const guard = evaluateLocalRouteGuard(request.nextUrl.pathname);
  if (!guard.allowed) {
    return NextResponse.json(
      { error: { code: guard.code, message: guard.message } },
      { status: guard.status },
    );
  }
  return null;
}
