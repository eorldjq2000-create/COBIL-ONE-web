import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createInternalTicket,
  assignTicket,
  transitionTicketStatus,
  addTicketComment,
  closeTicket,
  getTicketStats,
} from './index';
import { assertMonthOpen, AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { createMockHelpdeskDb } from './testDbHelper';

vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/finance/monthLock', () => {
  class MockMonthLockedError extends Error {
    code = 'ACCOUNTING_MONTH_LOCKED';
    constructor(month: string) {
      super(`Month ${month} is locked`);
      this.name = 'AccountingMonthLockedError';
    }
  }
  return {
    assertMonthOpen: vi.fn().mockResolvedValue(true),
    AccountingMonthLockedError: MockMonthLockedError,
  };
});

describe('helpdesk ticketService', () => {
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = createMockHelpdeskDb();
  });

  it('creates ticket with sequential number and sla_due', async () => {
    const ticket = await createInternalTicket(
      mockDb, 'COMPANY_TEST',
      {
        category: 'IT_EQUIPMENT', priority: 'HIGH',
        title: '노트북 배터리 교체 요청', content: '배터리 스웰링',
        branch_uid: 'BR_SEOUL',
      },
      { uid: 'USR_REQ_1', name: '홍길동', email: 'hong@cobil.kr' }
    );
    expect(ticket.id).toBeDefined();
    expect(ticket.ticket_no).toBe('HD-0001');
    expect(ticket.status).toBe('OPEN');
    expect(ticket.sla_due).toBeDefined();
  });

  it('assigns ticket and transitions to ASSIGNED', async () => {
    const ticket = await createInternalTicket(
      mockDb, 'COMPANY_TEST',
      { category: 'SOFTWARE', priority: 'NORMAL', title: '권한', content: 'SCM 권한' },
      { uid: 'USR_REQ_1', name: '홍길동' }
    );
    const assigned = await assignTicket(
      mockDb, 'COMPANY_TEST', ticket.id,
      { assignee_uid: 'USR_ENG_1', assignee_name: '김엔지니어' },
      { uid: 'USR_ADMIN', name: '관리자' }
    );
    expect(assigned.status).toBe('ASSIGNED');
    expect(assigned.assignee?.name).toBe('김엔지니어');
  });

  it('transitions through IN_PROGRESS and RESOLVED', async () => {
    const ticket = await createInternalTicket(
      mockDb, 'COMPANY_TEST',
      { category: 'FACILITY', priority: 'LOW', title: '의자 교체', content: '바퀴 파손' },
      { uid: 'USR_1' }
    );
    const inProg = await transitionTicketStatus(
      mockDb, 'COMPANY_TEST', ticket.id, 'IN_PROGRESS', '진행', { uid: 'USR_ENG_1' }
    );
    expect(inProg.status).toBe('IN_PROGRESS');

    const resolved = await transitionTicketStatus(
      mockDb, 'COMPANY_TEST', ticket.id, 'RESOLVED', '완료', { uid: 'USR_ENG_1' }
    );
    expect(resolved.status).toBe('RESOLVED');
    expect(resolved.resolved_at).toBeDefined();
  });

  it('adds comments append-only', async () => {
    const ticket = await createInternalTicket(
      mockDb, 'COMPANY_TEST',
      { category: 'GENERAL', priority: 'NORMAL', title: '질문', content: '예약 문의' },
      { uid: 'USR_1' }
    );
    const withComment = await addTicketComment(
      mockDb, 'COMPANY_TEST', ticket.id, '1층 안내데스크에 문의하시면 됩니다.', false,
      { uid: 'USR_ADMIN', name: '총무팀' }
    );
    expect(withComment.comments.length).toBe(1);
  });

  it('closes ticket with cost and checks monthLock', async () => {
    const ticket = await createInternalTicket(
      mockDb, 'COMPANY_TEST',
      { category: 'IT_EQUIPMENT', priority: 'HIGH', title: '모니터 수리', content: '패널 불량' },
      { uid: 'USR_1' }
    );
    await transitionTicketStatus(mockDb, 'COMPANY_TEST', ticket.id, 'IN_PROGRESS', '진행', { uid: 'USR_ENG' });
    await transitionTicketStatus(mockDb, 'COMPANY_TEST', ticket.id, 'RESOLVED', '완료', { uid: 'USR_ENG' });

    const closed = await closeTicket(
      mockDb, 'COMPANY_TEST', ticket.id,
      {
        cost_items: [{ description: '패널 부품대', amount: 80000 }],
        satisfaction: { rating: 5, feedback: '빠른 조치 감사합니다!' },
      },
      { uid: 'USR_1', name: '홍길동' },
      true
    );
    expect(closed.status).toBe('CLOSED');
    expect(closed.total_cost).toBe(88000);
    expect(assertMonthOpen).toHaveBeenCalled();
  });

  it('Task 6: closes ticket when feedback is undefined and no cost (no invoice_ref), without throwing on undefined fields', async () => {
    const ticket = await createInternalTicket(
      mockDb, 'COMPANY_TEST',
      { category: 'GENERAL', priority: 'LOW', title: '단순 문의', content: '내용' },
      { uid: 'USR_1' }
    );
    await transitionTicketStatus(mockDb, 'COMPANY_TEST', ticket.id, 'RESOLVED', '완료', { uid: 'USR_ENG' });

    const closed = await closeTicket(
      mockDb, 'COMPANY_TEST', ticket.id,
      {
        satisfaction: { rating: 5 },
      },
      { uid: 'USR_1', name: '홍길동' },
      true
    );
    expect(closed.status).toBe('CLOSED');
    expect(closed.satisfaction?.rating).toBe(5);
    expect(closed.satisfaction).not.toHaveProperty('feedback');
    expect(closed.invoice_ref).toBeUndefined();
  });

  it('fails closing if accounting month is locked', async () => {
    vi.mocked(assertMonthOpen).mockRejectedValueOnce(
      new AccountingMonthLockedError('2026-10')
    );
    const ticket = await createInternalTicket(
      mockDb, 'COMPANY_TEST',
      { category: 'IT_EQUIPMENT', priority: 'NORMAL', title: '외장하드', content: '백업용' },
      { uid: 'USR_1' }
    );
    await transitionTicketStatus(mockDb, 'COMPANY_TEST', ticket.id, 'IN_PROGRESS', '진행', { uid: 'USR_ENG' });
    await transitionTicketStatus(mockDb, 'COMPANY_TEST', ticket.id, 'RESOLVED', '완료', { uid: 'USR_ENG' });

    await expect(
      closeTicket(
        mockDb, 'COMPANY_TEST', ticket.id,
        { cost_items: [{ description: '외장하드', amount: 100000 }] },
        { uid: 'USR_1' },
        true
      )
    ).rejects.toThrow('Month 2026-10 is locked');
  });

  it('aggregates ticket stats', async () => {
    await createInternalTicket(
      mockDb, 'COMPANY_TEST',
      { category: 'HR', priority: 'LOW', title: '휴가 문의', content: '휴가' },
      { uid: 'USR_1' }
    );
    const stats = await getTicketStats(mockDb, 'COMPANY_TEST');
    expect(stats.total).toBeGreaterThanOrEqual(1);
    expect(stats.open).toBeGreaterThanOrEqual(1);
  });
});
