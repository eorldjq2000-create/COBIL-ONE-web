import { createHash } from 'node:crypto';
import os from 'node:os';
import { z } from 'zod';
import { isCookieSecure } from '@/server/auth/browserSessionCookie';
import { postLicenseServer } from './licenseClient';

export const LICENSE_TICKET_COOKIE = 'cobil_license_ticket';
const TICKET_MAX_AGE_SEC = 48 * 3600;

export const licenseConsentsSchema = z
  .array(z.object({ type: z.string().regex(/^[A-Z_]{2,32}$/), version: z.string().min(1).max(32) }).strict())
  .max(10);
export type LicenseConsent = z.infer<typeof licenseConsentsSchema>[number];

export interface LicenseLoginResult {
  ticket: string; sessionVersion: number; expiresAt: number; licenseExpiresAt: number; daysRemaining: number; plan: string;
}

// ponytail: 호스트 이름·CPU 가 바뀌면 지문이 바뀌어 DEVICE_MISMATCH → 다시 로그인. 하드웨어 ID 가 필요해지면 그때 바꾼다.
export function computeDeviceFingerprint(): string {
  const cpu = os.cpus()[0]?.model ?? '';
  return createHash('sha256').update([os.hostname(), os.platform(), os.arch(), cpu, String(os.totalmem())].join('|')).digest('hex');
}

export function loginLicenseSession(input: { userId: string; consents?: LicenseConsent[] }, f?: typeof fetch) {
  return postLicenseServer<LicenseLoginResult>(
    '/api/v1/auth/login',
    { ['userId']: input.userId, deviceFingerprint: computeDeviceFingerprint(), consents: input.consents },
    f,
  );
}

function ticketCookie(value: string, maxAge: number, secure: boolean): string {
  return `${LICENSE_TICKET_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

export async function issueLicenseTicketCookie(
  request: Request, userId: string, consents?: LicenseConsent[], f?: typeof fetch,
): Promise<string | null> {
  try {
    const { ticket } = await loginLicenseSession({ userId, consents }, f);
    if (typeof ticket !== 'string' || !ticket) return null;
    return ticketCookie(encodeURIComponent(ticket), TICKET_MAX_AGE_SEC, isCookieSecure(request));
  } catch {
    return null;
  }
}

export function clearLicenseTicket(response: Response, request: Request): Response {
  response.headers.append('Set-Cookie', ticketCookie('', 0, isCookieSecure(request)));
  return response;
}

export function readLicenseTicket(req: Request): string | undefined {
  const header = req.headers.get('x-license-ticket')?.trim();
  if (header) return header;
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k !== LICENSE_TICKET_COOKIE || rest.length === 0) continue;
    try {
      return decodeURIComponent(rest.join('=')) || undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}
