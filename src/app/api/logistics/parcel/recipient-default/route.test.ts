import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as apiAuth from '@/lib/api-auth';
import * as canIssueMod from '@/lib/logistics/parcel/canIssueParcel';
import * as recipientDefMod from '@/services/logistics/parcelRecipientDefault';
import { GET } from './route';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

describe('GET /api/logistics/parcel/recipient-default', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const createReq = (url: string) => new NextRequest(new URL(url, 'http://localhost'));

  it('returns 401 when authentication fails', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      error: 'UNAUTHORIZED',
      status: 401,
    } as any);

    const res = await GET(createReq('http://localhost/api/logistics/parcel/recipient-default?shipment_id=SH-1'));
    expect(res.status).toBe(401);
  });

  it('returns 403 PARCEL_FORBIDDEN when user lacks parcel issue permission', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid: 'user-viewer',
      userData: { company_code: 'CC_TEST', role: 'viewer' },
    } as any);
    vi.spyOn(canIssueMod, 'canIssueParcel').mockResolvedValue(false);

    const res = await GET(createReq('http://localhost/api/logistics/parcel/recipient-default?shipment_id=SH-1'));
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

    const res = await GET(createReq('http://localhost/api/logistics/parcel/recipient-default'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('REQUIRED_PARAM');
  });

  it('returns 200 and recipient default data when authorized', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid: 'user-admin',
      userData: { company_code: 'CC_TEST', role: 'admin' },
    } as any);
    vi.spyOn(canIssueMod, 'canIssueParcel').mockResolvedValue(true);
    vi.spyOn(recipientDefMod, 'getRecipientDefault').mockResolvedValue({
      name: '홍길동',
      phone: '01012345678',
      zip: '04524',
      address: '서울 중구',
      address_detail: '101호',
      source: 'LAST_ISSUE',
    });

    const res = await GET(createReq('http://localhost/api/logistics/parcel/recipient-default?shipment_id=SH-1'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.name).toBe('홍길동');
    expect(body.source).toBe('LAST_ISSUE');
  });

  it('propagates 404 SHIPMENT_NOT_FOUND when service throws', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid: 'user-admin',
      userData: { company_code: 'CC_TEST', role: 'admin' },
    } as any);
    vi.spyOn(canIssueMod, 'canIssueParcel').mockResolvedValue(true);
    vi.spyOn(recipientDefMod, 'getRecipientDefault').mockRejectedValue(
      new recipientDefMod.ParcelRecipientDefaultError('Not found', 404, 'SHIPMENT_NOT_FOUND')
    );

    const res = await GET(createReq('http://localhost/api/logistics/parcel/recipient-default?shipment_id=NON_EXISTENT'));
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
    vi.spyOn(recipientDefMod, 'getRecipientDefault').mockRejectedValue(
      new recipientDefMod.ParcelRecipientDefaultError('Forbidden branch', 403, 'SHIPMENT_BRANCH_FORBIDDEN')
    );

    const res = await GET(createReq('http://localhost/api/logistics/parcel/recipient-default?shipment_id=SH-DIFF-BRANCH'));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('SHIPMENT_BRANCH_FORBIDDEN');
  });
});
