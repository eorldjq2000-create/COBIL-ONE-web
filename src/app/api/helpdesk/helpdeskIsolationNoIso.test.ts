import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as postTicket } from './tickets/route';
import { GET as getTicketDetail } from './tickets/[id]/route';
import { POST as postComment } from './tickets/[id]/comments/route';
import { createMockHelpdeskDb } from '@/services/helpdesk/testDbHelper';

const mockDb = createMockHelpdeskDb();

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => mockDb),
}));

vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/branch/serverScope', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/branch/serverScope')>();
  return {
    ...actual,
    readBranchSwitch: vi.fn().mockImplementation(async (db, cc) => {
      const snap = await db.collection('Companies').doc(cc).get();
      return snap.data()?.branch_isolation === true;
    }),
  };
});

import { verifyUser } from '@/lib/api-auth';

describe('Helpdesk Non-Isolation Tests', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
  });

  it('Task 7: 격리 꺼진 회사의 지점 직원이 무지점 티켓을 조회·댓글 모두 가능하다', async () => {
    await mockDb.collection('Companies').doc('COMP_HD_NO_ISO').set({
      branch_isolation: false,
    });

    (verifyUser as any).mockResolvedValue({
      status: 200,
      uid: 'USR_CREATOR',
      userData: { company_code: 'COMP_HD_NO_ISO', role: 'staff' },
    });

    const createRes = await postTicket(new NextRequest('http://localhost/api/helpdesk/tickets', {
      method: 'POST',
      body: JSON.stringify({
        category: 'GENERAL',
        priority: 'NORMAL',
        title: '전사 공통 무지점 티켓',
        content: '본사/지점 공통 문의',
      }),
    }));
    const { ticket } = await createRes.json();
    expect(ticket.id).toBeDefined();

    (verifyUser as any).mockResolvedValue({
      status: 200,
      uid: 'USR_BRANCH_STAFF',
      userData: {
        company_code: 'COMP_HD_NO_ISO',
        branch_uid: 'BRANCH_A',
        role: 'staff',
        rank: '사원',
      },
    });

    const getRes = await getTicketDetail(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}`),
      { params: Promise.resolve({ id: ticket.id }) }
    );
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.ticket.id).toBe(ticket.id);

    const commentRes = await postComment(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          content: '지점 직원 답변 댓글입니다.',
        }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );
    expect(commentRes.status).toBe(200);
    const commentJson = await commentRes.json();
    expect(commentJson.ticket.comments.length).toBeGreaterThan(0);
    expect(commentJson.ticket.comments[0].content).toBe('지점 직원 답변 댓글입니다.');
  });
});
