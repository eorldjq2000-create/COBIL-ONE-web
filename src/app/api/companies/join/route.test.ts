/* eslint-disable no-restricted-syntax */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/companies/join', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects without bearer token with 401', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/join', {
        method: 'POST',
        body: JSON.stringify({ companyCode: 'COMP-A' }),
      })
    );
    expect(res.status).toBe(401);
  });

  it('rejects joining a PERSONAL plan company', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-1' });

    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref.id === 'COMP-PERSONAL') {
            return {
              exists: true,
              data: () => ({ planType: 'PERSONAL', company_name: 'Solo Corp' }),
            };
          }
          return { exists: true, data: () => ({}) };
        }),
        update: vi.fn(),
      };
      return await cb(transaction);
    });

    const docMock = vi.fn((id: string) => ({ id }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/join', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({ companyCode: 'COMP-PERSONAL' }),
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('개인용 체험판');
  });

  it('allows joining valid enterprise company and sets user to pending approval', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-1' });

    const updateMock = vi.fn();
    const setMock = vi.fn();
    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref.id === 'COMP-CORP') {
            return {
              exists: true,
              data: () => ({
                planType: 'COMPANY_15',
                company_name: 'Corp Inc',
                is_blocked: false,
                currentStaffCount: 5,
              }),
            };
          }
          return { exists: true, data: () => ({}) };
        }),
        update: updateMock,
        set: setMock,
      };
      return await cb(transaction);
    });

    const docMock = vi.fn((id: string) => ({ id }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/join', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({ companyCode: 'comp-corp' }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.companyName).toBe('Corp Inc');
    expect(setMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        company_code: 'COMP-CORP',
        is_approved: false,
      }),
      { merge: true }
    );
  });
});
