import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertLocalLicenseWritable, clearLicenseWriteGuardCache } from '@/server/local/licenseWriteGuard';
import { LicenseClientError, type LicenseStatusResult } from '@/server/local/licenseClient';

type StatusParams = { ticket?: string; deviceFingerprint?: string; nowMs?: number };
const USER = 'user-1';
const NOW = Date.parse('2026-11-26T00:00:00.000Z');

function req(method: string, path: string, ticket?: string): Request {
  const headers: Record<string, string> = {};
  if (ticket) headers.cookie = `cobil_license_ticket=${encodeURIComponent(ticket)}`;
  return new Request(`http://localhost${path}`, { method, headers });
}

function status(over: Partial<LicenseStatusResult> = {}): LicenseStatusResult {
  return { active: true, valid: true, source: 'ONLINE', user_id: USER, daysRemaining: 100, dDayLabel: 'D-100', readOnly: false, alertStage: 'NONE', ...over };
}

let prevLocal: string | undefined;
beforeEach(() => {
  prevLocal = process.env.COBIL_LOCAL_MODE;
  process.env.COBIL_LOCAL_MODE = 'true';
  clearLicenseWriteGuardCache();
});
afterEach(() => {
  if (prevLocal === undefined) delete process.env.COBIL_LOCAL_MODE;
  else process.env.COBIL_LOCAL_MODE = prevLocal;
});

describe('C-LIC2 local license write guard', () => {
  it('does nothing outside local mode, for reads, and for exempt export/license paths', async () => {
    const getStatus = vi.fn(async (_p: StatusParams) => status());
    delete process.env.COBIL_LOCAL_MODE;
    await expect(assertLocalLicenseWritable(req('POST', '/api/v2/sales'), USER, { getStatus })).resolves.toBeUndefined();
    process.env.COBIL_LOCAL_MODE = 'true';
    await expect(assertLocalLicenseWritable(req('GET', '/api/v2/sales'), USER, { getStatus })).resolves.toBeUndefined();
    for (const p of ['/api/v2/me/license', '/api/v2/exports', '/api/v2/exports/abc/download', '/api/v2/analytics/export', '/api/v2/documents/hwp/export']) {
      await expect(assertLocalLicenseWritable(req('POST', p), USER, { getStatus })).resolves.toBeUndefined();
    }
    expect(getStatus).not.toHaveBeenCalled();
  });

  it('blocks writes without a ticket, for another user, and when read-only', async () => {
    await expect(assertLocalLicenseWritable(req('POST', '/api/v2/sales'), USER, { getStatus: vi.fn(async (_p: StatusParams) => status()) }))
      .rejects.toMatchObject({ status: 403, code: 'LICENSE_TICKET_REQUIRED' });
    await expect(assertLocalLicenseWritable(req('POST', '/api/v2/sales', 't1'), USER, { nowMs: NOW, getStatus: vi.fn(async (_p: StatusParams) => status({ user_id: 'someone-else' })) }))
      .rejects.toMatchObject({ status: 403, code: 'LICENSE_USER_MISMATCH' });
    await expect(assertLocalLicenseWritable(req('PATCH', '/api/v2/sales', 't2'), USER, { nowMs: NOW, getStatus: vi.fn(async (_p: StatusParams) => status({ readOnly: true, active: false })) }))
      .rejects.toMatchObject({ status: 403, code: 'LICENSE_READ_ONLY' });
  });

  it('turns a superseded session into 409 SESSION_SUPERSEDED', async () => {
    const getStatus = vi.fn(async (_p: StatusParams): Promise<LicenseStatusResult> => {
      throw new LicenseClientError('SESSION_SUPERSEDED', 409, '다른 PC에서 로그인되었습니다');
    });
    await expect(assertLocalLicenseWritable(req('DELETE', '/api/v2/sales/1', 't3'), USER, { nowMs: NOW, getStatus }))
      .rejects.toMatchObject({ status: 409, code: 'SESSION_SUPERSEDED' });
  });

  it('checks with the server device fingerprint and caches a writable answer for five minutes', async () => {
    const getStatus = vi.fn(async (_p: StatusParams) => status());
    await assertLocalLicenseWritable(req('POST', '/api/v2/sales', 't4'), USER, { nowMs: NOW, getStatus });
    await assertLocalLicenseWritable(req('POST', '/api/v2/sales', 't4'), USER, { nowMs: NOW + 4 * 60_000, getStatus });
    expect(getStatus).toHaveBeenCalledTimes(1);
    expect(getStatus.mock.calls[0][0].ticket).toBe('t4');
    expect(String(getStatus.mock.calls[0][0].deviceFingerprint)).toMatch(/^[0-9a-f]{64}$/);
    await assertLocalLicenseWritable(req('POST', '/api/v2/sales', 't4'), USER, { nowMs: NOW + 6 * 60_000, getStatus });
    expect(getStatus).toHaveBeenCalledTimes(2);
  });
});
