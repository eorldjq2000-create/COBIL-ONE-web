import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  mockDocGet: vi.fn(),
  mockMessengerAdd: vi.fn(),
  adminDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mocks.adminDb }));
vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/collaboration/messenger/send (Tenant Isolation & BOLA Defense)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';

    mocks.adminDb.collection.mockImplementation((collName: string) => {
      if (collName === 'Users') {
        return {
          doc: vi.fn(() => ({
            get: mocks.mockDocGet,
          })),
        };
      }
      if (collName === 'Companies') {
        return {
          doc: vi.fn((target_company_code: string) => ({
            collection: vi.fn((subColl: string) => ({
              add: (payload: any) => mocks.mockMessengerAdd(target_company_code, subColl, payload),
            })),
          })),
        };
      }
      return {};
    });
  });

  it('rejects unauthenticated request when Authorization header is missing', async () => {
    const req = new NextRequest('http://localhost:3000/api/collaboration/messenger/send', {
      method: 'POST',
      body: JSON.stringify({ content: '안녕하세요' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('ignores body companyCode and forces authenticated user company_code for messenger document path', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user_123' });
    mocks.mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'AUTHENTICATED_COMPANY', user_name: '테스트사용자' }),
    });
    mocks.mockMessengerAdd.mockResolvedValue({ id: 'msg_1' });

    const req = new NextRequest('http://localhost:3000/api/collaboration/messenger/send', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        content: 'BOLA 테스트 메시지',
        // eslint-disable-next-line no-restricted-syntax -- intentionally testing that legacy companyCode parameter is ignored
        companyCode: 'ATTACKER_COMPANY_TARGET',
        docData: { company_code: 'ATTACKER_COMPANY_TARGET' },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.mockMessengerAdd).toHaveBeenCalledWith(
      'AUTHENTICATED_COMPANY',
      'Messenger',
      expect.objectContaining({
        sender_uid: 'user_123',
        sender_name: '테스트사용자',
        content: 'BOLA 테스트 메시지',
      })
    );
  });
});
