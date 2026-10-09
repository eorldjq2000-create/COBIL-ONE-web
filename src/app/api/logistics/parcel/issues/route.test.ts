import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as apiAuth from '@/lib/api-auth';
import * as canIssueMod from '@/lib/logistics/parcel/canIssueParcel';
import * as issueListMod from '@/services/logistics/parcelIssueList';
import { GET } from './route';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

describe('GET /api/logistics/parcel/issues', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const createReq = (url: string) => new NextRequest(new URL(url, 'http://localhost'));

  it('returns 401 when authentication fails', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      error: 'UNAUTHORIZED',
      status: 401,
    } as any);

    const res = await GET(createReq('http://localhost/api/logistics/parcel/issues?shipment_id=SH-1'));
    expect(res.status).toBe(401);
  });

  it('returns 403 PARCEL_FORBIDDEN when user lacks parcel issue permission', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid: 'user-viewer',
      userData: { company_code: 'CC_TEST', role: 'viewer' },
    } as any);
    vi.spyOn(canIssueMod, 'canIssueParcel').mockResolvedValue(false);

    const res = await GET(createReq('http://localhost/api/logistics/parcel/issues?shipment_id=SH-1'));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('PARCEL_FORBIDDEN');
  });

  it('returns 400 when shipment_id parameter is missing', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid: 'user-admin',
      userData: { company_code: 'CC_TEST', role: 'admin' },
    } as any);
    vi.spyOn(canIssueMod, 'canIssueParcel').mockResolvedValue(true);

    const res = await GET(createReq('http://localhost/api/logistics/parcel/issues'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('REQUIRED_PARAM');
  });

  it('returns 200 and issues list when authorized', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid: 'user-admin',
      userData: { company_code: 'CC_TEST', role: 'admin' },
    } as any);
    vi.spyOn(canIssueMod, 'canIssueParcel').mockResolvedValue(true);
    vi.spyOn(issueListMod, 'listIssues').mockResolvedValue([
      {
        issue_id: 'ISSUE-1',
        state: 'ISSUED',
        carrier_code: 'EPOST',
        tracking_number: '6892012345678',
        issue_env: 'live',
        parcel: { size: 'M' },
        recipient: { name: '홍길동' },
        error_code: null,
        created_at: 100,
        finalized_at: 101,
        canceled_at: null,
      },
    ]);

    const res = await GET(createReq('http://localhost/api/logistics/parcel/issues?shipment_id=SH-1'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.issues).toHaveLength(1);
    expect(body.issues[0].issue_id).toBe('ISSUE-1');
  });

  it('passes key parameter to listIssues and handles 400 INVALID_IDEMPOTENCY_KEY', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid: 'user-admin',
      userData: { company_code: 'CC_TEST', role: 'admin' },
    } as any);
    vi.spyOn(canIssueMod, 'canIssueParcel').mockResolvedValue(true);
    vi.spyOn(issueListMod, 'listIssues').mockRejectedValue(
      new issueListMod.ParcelIssueListError('Invalid key', 400, 'INVALID_IDEMPOTENCY_KEY')
    );

    const res = await GET(createReq('http://localhost/api/logistics/parcel/issues?shipment_id=SH-1&key=short'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('INVALID_IDEMPOTENCY_KEY');
  });

  it('propagates 404 SHIPMENT_NOT_FOUND when service throws', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid: 'user-admin',
      userData: { company_code: 'CC_TEST', role: 'admin' },
    } as any);
    vi.spyOn(canIssueMod, 'canIssueParcel').mockResolvedValue(true);
    vi.spyOn(issueListMod, 'listIssues').mockRejectedValue(
      new issueListMod.ParcelIssueListError('Not found', 404, 'SHIPMENT_NOT_FOUND')
    );

    const res = await GET(createReq('http://localhost/api/logistics/parcel/issues?shipment_id=NON_EXISTENT'));
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.code).toBe('SHIPMENT_NOT_FOUND');
  });

  it('propagates 403 SHIPMENT_BRANCH_FORBIDDEN when service throws for different branch', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid: 'user-branch',
      userData: { company_code: 'CC_TEST', role: 'user', branch_uid: 'SEOUL' },
    } as any);
    vi.spyOn(canIssueMod, 'canIssueParcel').mockResolvedValue(true);
    vi.spyOn(issueListMod, 'listIssues').mockRejectedValue(
      new issueListMod.ParcelIssueListError('Forbidden branch', 403, 'SHIPMENT_BRANCH_FORBIDDEN')
    );

    const res = await GET(createReq('http://localhost/api/logistics/parcel/issues?shipment_id=SH-DIFF-BRANCH'));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('SHIPMENT_BRANCH_FORBIDDEN');
  });
});
