import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  mockBatchUpdate: vi.fn(),
  mockBatchCommit: vi.fn(),
  mockDocGet: vi.fn(),
  adminDb: {
    collection: vi.fn(),
    batch: vi.fn(),
  },
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mocks.adminDb }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    arrayUnion: vi.fn((val) => ({ _methodName: 'arrayUnion', val })),
  },
}));

import { POST } from './route';

describe('POST /api/collaboration/messenger/read (Room-Aware Mark Read)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';

    mocks.adminDb.batch.mockReturnValue({
      update: mocks.mockBatchUpdate,
      commit: mocks.mockBatchCommit.mockResolvedValue(undefined),
    });

    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn((id: string) => ({
            id,
            get: () => mocks.mockDocGet(id),
          })),
        })),
      })),
    });
  });

  it('rejects unauthenticated request with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });

    const req = new NextRequest('http://localhost:3000/api/collaboration/messenger/read', {
      method: 'POST',
      body: JSON.stringify({ messageIds: ['msg_1'] }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('skips messages in others 1:1 chat rooms and only updates accessible ones', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'my_uid',
      userData: { company_code: 'COMPANY_A' },
      status: 200,
    });

    // msg_other: others room (other_1_other_2)
    // msg_my_1on1: my room (my_uid_other_1)
    // msg_global: global room
    mocks.mockDocGet.mockImplementation(async (id: string) => {
      if (id === 'msg_other') {
        return {
          exists: true,
          ref: { id: 'msg_other' },
          data: () => ({ chatId: 'other_1_other_2', content: '남의 비밀' }),
        };
      }
      if (id === 'msg_my_1on1') {
        return {
          exists: true,
          ref: { id: 'msg_my_1on1' },
          data: () => ({ chatId: 'my_uid_other_1', content: '내 1:1' }),
        };
      }
      if (id === 'msg_global') {
        return {
          exists: true,
          ref: { id: 'msg_global' },
          data: () => ({ chatId: 'global', content: '공지' }),
        };
      }
      return { exists: false };
    });

    const req = new NextRequest('http://localhost:3000/api/collaboration/messenger/read', {
      method: 'POST',
      body: JSON.stringify({ messageIds: ['msg_other', 'msg_my_1on1', 'msg_global', 'msg_missing'] }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.updatedCount).toBe(2);

    // Only msg_my_1on1 and msg_global should be updated
    expect(mocks.mockBatchUpdate).toHaveBeenCalledTimes(2);
    expect(mocks.mockBatchCommit).toHaveBeenCalledTimes(1);
  });
});
