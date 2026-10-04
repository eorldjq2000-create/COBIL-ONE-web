import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { TERMS_VERSION, PRIVACY_VERSION } from '@/lib/legal/policyVersions';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  getAdminDb: vi.fn(),
  getPricingConfig: vi.fn(),
  getSeatTable: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/billing/seatPolicy.server', () => ({ getPricingConfig: mocks.getPricingConfig }));
vi.mock('@/lib/billing/seatPolicy', () => ({ getSeatTable: mocks.getSeatTable }));

import { POST as joinPost } from './join/route';
import { POST as createPersonalPost } from './create-personal/route';

describe('SEC-BYPASS: Consent enforcement in join & create-personal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST /api/companies/join', () => {
    it('동의 미포함 시 400 REQUIRED_CONSENT_MISSING 반환 및 DB 접근/쓰기 0', async () => {
      mocks.verifyTokenWithMfa.mockResolvedValue({
        uid: 'user-join-1',
        decoded: { email: 'join@example.com' },
      });
      const runTransactionMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({
        runTransaction: runTransactionMock,
      });

      const res = await joinPost(
        new NextRequest('http://localhost:3000/api/companies/join', {
          method: 'POST',
          body: JSON.stringify({
            company_code: 'COMP-A',
            agreeTerms: false,
            agreePrivacy: true,
          }),
        })
      );

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe('REQUIRED_CONSENT_MISSING');
      expect(runTransactionMock).toHaveBeenCalledTimes(0);
    });

    it('동의 포함 시 정상 가입 및 Users 문서에 동의 4필드 기록', async () => {
      mocks.verifyTokenWithMfa.mockResolvedValue({
        uid: 'user-join-1',
        decoded: { email: 'join@example.com', name: '가입자' },
      });

      let capturedUserDocData: Record<string, unknown> | null = null;
      const queryObj = {
        where: vi.fn(() => queryObj),
      };
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn((colName: string) => ({
          doc: vi.fn((id: string) => ({ id, path: `${colName}/${id}` })),
          where: vi.fn(() => queryObj),
        })),
        runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
          const fakeTx = {
            get: vi.fn(async (ref: any) => {
              if (ref.path === 'Users/user-join-1') {
                return { exists: false, data: () => ({}) };
              }
              if (ref.path === 'Companies/COMP-A') {
                return {
                  exists: true,
                  data: () => ({ company_name: '테스트회사', planType: 'COMPANY_5' }),
                };
              }
              // Users query / StaffInvites query
              return { docs: [] };
            }),
            update: vi.fn(),
            set: vi.fn((ref: any, data: any) => {
              if (ref.path === 'Users/user-join-1') {
                capturedUserDocData = data;
              }
            }),
          };
          return cb(fakeTx);
        }),
      });

      mocks.getPricingConfig.mockResolvedValue({});
      mocks.getSeatTable.mockReturnValue({ joinCap: 10 });

      const res = await joinPost(
        new NextRequest('http://localhost:3000/api/companies/join', {
          method: 'POST',
          body: JSON.stringify({
            company_code: 'COMP-A',
            agreeTerms: true,
            agreePrivacy: true,
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(capturedUserDocData).not.toBeNull();
      expect(capturedUserDocData).toMatchObject({
        terms_version: TERMS_VERSION,
        privacy_version: PRIVACY_VERSION,
      });
      expect(capturedUserDocData?.['terms_agreed_at']).toBeDefined();
      expect(capturedUserDocData?.['privacy_agreed_at']).toBeDefined();
    });
  });

  describe('POST /api/companies/create-personal', () => {
    it('동의 미포함 시 400 REQUIRED_CONSENT_MISSING 반환 및 DB 접근/쓰기 0', async () => {
      mocks.verifyTokenWithMfa.mockResolvedValue({
        uid: 'user-pers-1',
        decoded: { email: 'pers@example.com' },
      });
      const compGetMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({ get: compGetMock })),
        })),
      });

      const res = await createPersonalPost(
        new NextRequest('http://localhost:3000/api/companies/create-personal', {
          method: 'POST',
          body: JSON.stringify({
            agreeTerms: true,
            agreePrivacy: false,
          }),
        })
      );

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe('REQUIRED_CONSENT_MISSING');
      expect(compGetMock).toHaveBeenCalledTimes(0);
    });

    it('동의 포함 시 Users 문서에 동의 4필드 기록', async () => {
      mocks.verifyTokenWithMfa.mockResolvedValue({
        uid: 'user-pers-1',
        decoded: { email: 'pers@example.com' },
      });

      let capturedUserDocData: Record<string, unknown> | null = null;
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn((colName: string) => ({
          doc: vi.fn((id: string) => {
            if (colName === 'Companies') {
              return {
                get: vi.fn().mockResolvedValue({ exists: true }),
              };
            }
            if (colName === 'Users') {
              return {
                get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ email: 'pers@example.com' }) }),
                set: vi.fn((data: any) => {
                  capturedUserDocData = data;
                }),
              };
            }
            return {};
          }),
        })),
      });

      const res = await createPersonalPost(
        new NextRequest('http://localhost:3000/api/companies/create-personal', {
          method: 'POST',
          body: JSON.stringify({
            agreeTerms: true,
            agreePrivacy: true,
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(capturedUserDocData).not.toBeNull();
      expect(capturedUserDocData).toMatchObject({
        terms_version: TERMS_VERSION,
        privacy_version: PRIVACY_VERSION,
      });
      expect(capturedUserDocData?.['terms_agreed_at']).toBeDefined();
      expect(capturedUserDocData?.['privacy_agreed_at']).toBeDefined();
    });
  });
});
