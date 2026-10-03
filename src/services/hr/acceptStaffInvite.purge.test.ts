import { describe, it, expect, vi } from 'vitest';
import { acceptStaffInvite } from './acceptStaffInvite';

const { mockDelete } = vi.hoisted(() => ({ mockDelete: vi.fn(() => '__DELETE__') }));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    delete: mockDelete,
    serverTimestamp: () => '__TS__',
    increment: (n: number) => n,
  },
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: () => ({
      doc: () => ({ collection: () => ({ where: () => ({}) }) }),
    }),
  }),
}));

describe('acceptStaffInvite 수락 시 개인정보 파기', () => {
  it('update 에서 name·email·phone 을 삭제하고 user_name 은 원래 이름', async () => {
    const ref = { id: 'inv1' };
    const transaction = {
      get: vi.fn().mockResolvedValue({
        empty: false,
        docs: [
          {
            id: 'inv1',
            ref,
            data: () => ({
              status: 'PENDING',
              name: '홍길동',
              email: 'a@b.com',
              phone: '010-0000-0000',
              expires_at: { toDate: () => new Date(Date.now() + 86400000) },
            }),
          },
        ],
      }),
      update: vi.fn(),
    };

    const result = await acceptStaffInvite({
      transaction: transaction as never,
      company_code: 'comp-a',
      inviteCode: 'CODE',
      uid: 'u1',
    });

    const patch = transaction.update.mock.calls[0][1];
    expect(patch.name).toBe('__DELETE__');
    expect(patch.email).toBe('__DELETE__');
    expect(patch.phone).toBe('__DELETE__');
    expect(patch.status).toBe('ACCEPTED');
    expect(result.user_name).toBe('홍길동');
  });
});
