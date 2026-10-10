import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import * as apiAuth from '@/lib/api-auth';
import * as parcelAuth from '@/lib/logistics/parcel/canIssueParcel';
import * as usageViewService from '@/services/usage/usageMonthlyView';
import { UsageViewError } from '@/services/usage/usageMonthlyView';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

describe('GET /api/usage/monthly', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const getReq = (url = 'http://localhost/api/usage/monthly') => GET(new NextRequest(url));

  it('returns 401 when authentication fails or company_code is missing', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce({
      error: 'Invalid token', status: 401, uid: '', userData: null,
    } as any);
    const res1 = await getReq();
    expect(res1.status).toBe(401);
    expect(await res1.json()).toEqual({ error: 'UNAUTHORIZED', code: 'UNAUTHORIZED' });

    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce({
      error: null, uid: 'user_1', userData: { role: 'user' },
    } as any);
    const res2 = await getReq();
    expect(res2.status).toBe(401);
  });

  it('returns 403 USAGE_FORBIDDEN for unauthorized user (viewer or no warehouse perm) with 0 service calls', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      error: null,
      uid: 'viewer_1',
      userData: { role: 'viewer', company_code: 'COMPANY_A' },
    } as any);
    vi.spyOn(parcelAuth, 'canIssueParcel').mockResolvedValue(false);
    const readSpy = vi.spyOn(usageViewService, 'readUsageMonthlyView');

    const res = await getReq();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'USAGE_FORBIDDEN', code: 'USAGE_FORBIDDEN' });
    expect(readSpy).not.toHaveBeenCalled();
  });

  it('calls service with view:full for master role', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      error: null,
      uid: 'master_1',
      userData: { role: 'master', company_code: 'COMPANY_A' },
    } as any);
    const readSpy = vi.spyOn(usageViewService, 'readUsageMonthlyView').mockResolvedValueOnce({
      view: 'full',
      current_month: '202610',
      month: '202610',
      features: { parcel_tracking: {} as any },
    });

    const res = await getReq();
    expect(res.status).toBe(200);
    expect(readSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ view: 'full', cc: 'COMPANY_A' })
    );
  });

  it('calls service with view:full for custom_permissions.canManageSettings: true', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      error: null,
      uid: 'manager_1',
      userData: {
        role: 'user',
        company_code: 'COMPANY_A',
        custom_permissions: { canManageSettings: true },
      },
    } as any);
    const readSpy = vi.spyOn(usageViewService, 'readUsageMonthlyView').mockResolvedValueOnce({
      view: 'full',
      current_month: '202610',
      month: '202610',
      features: { parcel_tracking: {} as any },
    });

    const res = await getReq();
    expect(res.status).toBe(200);
    expect(readSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ view: 'full' })
    );
  });

  it('returns 403 when top-level canManageSettings is true without custom_permissions and warehouse permission is absent', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      error: null,
      uid: 'user_fake_mgr',
      userData: {
        role: 'user',
        company_code: 'COMPANY_A',
        canManageSettings: true,
      },
    } as any);
    vi.spyOn(parcelAuth, 'canIssueParcel').mockResolvedValue(false);
    const readSpy = vi.spyOn(usageViewService, 'readUsageMonthlyView');

    const res = await getReq();
    expect(res.status).toBe(403);
    expect(readSpy).not.toHaveBeenCalled();
  });

  it('calls service with view:tracking when warehouse write permission is granted', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      error: null,
      uid: 'warehouse_op',
      userData: { role: 'user', company_code: 'COMPANY_A' },
    } as any);
    vi.spyOn(parcelAuth, 'canIssueParcel').mockResolvedValue(true);
    const readSpy = vi.spyOn(usageViewService, 'readUsageMonthlyView').mockResolvedValueOnce({
      view: 'tracking',
      current_month: '202610',
      month: '202610',
      features: { parcel_tracking: {} as any },
    });

    const res = await getReq();
    expect(res.status).toBe(200);
    expect(readSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ view: 'tracking' })
    );
  });

  it('returns 400 INVALID_MONTH when service throws UsageViewError', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      error: null,
      uid: 'master_1',
      userData: { role: 'master', company_code: 'COMPANY_A' },
    } as any);
    vi.spyOn(usageViewService, 'readUsageMonthlyView').mockRejectedValueOnce(new UsageViewError());

    const res = await getReq('http://localhost/api/usage/monthly?month=bad_month');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'INVALID_MONTH', code: 'INVALID_MONTH' });
  });

  it('returns 500 without leaking error details when unexpected error occurs', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      error: null,
      uid: 'master_1',
      userData: { role: 'master', company_code: 'COMPANY_A' },
    } as any);
    vi.spyOn(usageViewService, 'readUsageMonthlyView').mockRejectedValueOnce(
      new Error('Secret DB connection string failed')
    );

    const res = await getReq();
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({
      error: 'INTERNAL_SERVER_ERROR',
      code: 'INTERNAL_SERVER_ERROR',
    });
    expect(JSON.stringify(body)).not.toContain('Secret DB');
  });

  it('sets Cache-Control: no-store on successful response and does not leak company_code or uid', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      error: null,
      uid: 'secret_uid_123',
      userData: { role: 'master', company_code: 'secret_company_999' },
    } as any);
    vi.spyOn(usageViewService, 'readUsageMonthlyView').mockResolvedValueOnce({
      view: 'full',
      current_month: '202610',
      month: '202610',
      features: { parcel_tracking: {} as any },
    });

    const res = await getReq();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('no-store');

    const text = await res.text();
    expect(text).not.toContain('secret_uid_123');
    expect(text).not.toContain('secret_company_999');
    expect(text).not.toContain('"company_code"');
    expect(text).not.toContain('"uid"');
  });
});
