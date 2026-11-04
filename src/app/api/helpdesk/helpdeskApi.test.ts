import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getTickets, POST as postTicket } from './tickets/route';
import { GET as getTicketDetail } from './tickets/[id]/route';
import { POST as postAssign } from './tickets/[id]/assign/route';
import { POST as postStatus } from './tickets/[id]/status/route';
import { POST as postClose } from './tickets/[id]/close/route';
import { POST as postComment } from './tickets/[id]/comments/route';
import { GET as getStats } from './stats/route';
import { GET as getFaq } from './faq/route';
import { createMockHelpdeskDb } from '@/services/helpdesk/testDbHelper';

const mockDb = createMockHelpdeskDb();

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => mockDb),
}));

vi.mock('@/lib/moduleEntitlement', () => ({
  checkModuleEntitlement: vi.fn().mockResolvedValue({ allowed: true }),
}));

vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: vi.fn().mockResolvedValue(true),
  AccountingMonthLockedError: class extends Error {},
}));

import { verifyUser } from '@/lib/api-auth';

describe('Helpdesk API integration tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (verifyUser as any).mockResolvedValue({
      status: 200,
      uid: 'USR_TEST_1',
      userData: { company_code: 'COMP_HD', user_name: '홍길동', role: 'ADMIN', department: '기획팀' },
    });
  });

  it('handles 401 when unauthenticated', async () => {
    (verifyUser as any).mockResolvedValueOnce({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost/api/helpdesk/tickets');
    const res = await getTickets(req);
    expect(res.status).toBe(401);
  });

  it('creates and lists tickets', async () => {
    const postRes = await postTicket(new NextRequest('http://localhost/api/helpdesk/tickets', {
      method: 'POST',
      body: JSON.stringify({ category: 'IT_EQUIPMENT', priority: 'HIGH', title: '신규 모니터 요청', content: '개발용 27인치 모니터 필요' }),
    }));
    expect(postRes.status).toBe(201);
    const postData = await postRes.json();
    expect(postData.ticket.ticket_no).toBe('HD-0001');

    const getRes = await getTickets(new NextRequest('http://localhost/api/helpdesk/tickets?status=OPEN'));
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.tickets.length).toBeGreaterThanOrEqual(1);
  });

  it('gets ticket detail by id', async () => {
    const res = await getTicketDetail(new NextRequest('http://localhost/api/helpdesk/tickets/auto'), {
      params: Promise.resolve({ id: 'non_existent_id' }),
    });
    expect(res.status).toBe(404);
  });

  it('assigns ticket and updates status', async () => {
    const createRes = await postTicket(new NextRequest('http://localhost/api/helpdesk/tickets', {
      method: 'POST',
      body: JSON.stringify({ category: 'SOFTWARE', priority: 'NORMAL', title: '오피스 라이선스', content: '엑셀 필요' }),
    }));
    const { ticket } = await createRes.json();

    const assignRes = await postAssign(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ assignee_uid: 'ENG_1', assignee_name: '엔지니어' }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );
    expect(assignRes.status).toBe(200);

    const statusRes = await postStatus(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'IN_PROGRESS' }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );
    expect(statusRes.status).toBe(200);
  });

  it('adds comments and closes ticket with satisfaction', async () => {
    const createRes = await postTicket(new NextRequest('http://localhost/api/helpdesk/tickets', {
      method: 'POST',
      body: JSON.stringify({ category: 'FACILITY', priority: 'LOW', title: '도어락 배터리', content: '방전 경고음' }),
    }));
    const { ticket } = await createRes.json();

    const commentRes = await postComment(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: 'AA 배터리 4개 교체 예정' }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );
    expect(commentRes.status).toBe(200);

    await postStatus(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'RESOLVED' }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );

    const closeRes = await postClose(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/close`, {
        method: 'POST',
        body: JSON.stringify({ satisfaction: { rating: 5, feedback: '감사합니다' } }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );
    expect(closeRes.status).toBe(200);
  });

  it('fetches stats and faqs', async () => {
    const statsReq = new NextRequest('http://localhost/api/helpdesk/stats');
    const statsRes = await getStats(statsReq);
    expect(statsRes.status).toBe(200);

    const faqReq = new NextRequest('http://localhost/api/helpdesk/faq');
    const faqRes = await getFaq(faqReq);
    expect(faqRes.status).toBe(200);
    const faqData = await faqRes.json();
    expect(faqData.faqs.length).toBeGreaterThan(0);
  });

  it('blocks non-operator from assigning, closing with cost_items, or reading internal comments', async () => {
    const createRes = await postTicket(new NextRequest('http://localhost/api/helpdesk/tickets', {
      method: 'POST',
      body: JSON.stringify({ category: 'IT_EQUIPMENT', priority: 'NORMAL', title: '키보드 수리', content: '키 입력 불량' }),
    }));
    const { ticket } = await createRes.json();

    await postComment(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: '내부 전용 메모', is_internal: true }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );

    (verifyUser as any).mockResolvedValue({
      status: 200,
      uid: 'USR_TEST_1',
      userData: { company_code: 'COMP_HD', user_name: '홍길동', role: 'staff' },
    });

    const assignRes = await postAssign(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ assignee_uid: 'ENG_1', assignee_name: '엔지니어' }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );
    expect(assignRes.status).toBe(403);

    const closeWithCostRes = await postClose(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/close`, {
        method: 'POST',
        body: JSON.stringify({ cost_items: [{ description: '부품비', amount: 50000 }] }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );
    expect(closeWithCostRes.status).toBe(403);

    const detailRes = await getTicketDetail(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}`),
      { params: Promise.resolve({ id: ticket.id }) }
    );
    expect(detailRes.status).toBe(200);
    const detailData = await detailRes.json();
    expect(detailData.ticket.comments.some((c: any) => c.is_internal)).toBe(false);
  });
});
