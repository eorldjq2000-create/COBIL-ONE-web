import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as postTicket } from './tickets/route';
import { POST as postStatus } from './tickets/[id]/status/route';
import { POST as postClose } from './tickets/[id]/close/route';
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

describe('Helpdesk Double-Close & Deterministic Journal Tests', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
  });

  it('rejects double-closing with 409 and creates exactly 1 journal entry', async () => {
    (verifyUser as any).mockResolvedValue({
      status: 200,
      uid: 'USR_ADMIN_1',
      userData: { company_code: 'COMP_HD', user_name: '관리자', role: 'admin' },
    });

    const createRes = await postTicket(new NextRequest('http://localhost/api/helpdesk/tickets', {
      method: 'POST',
      body: JSON.stringify({
        category: 'IT_EQUIPMENT',
        priority: 'HIGH',
        title: '장비 점검',
        content: '장비 고장 수리',
      }),
    }));
    const { ticket } = await createRes.json();

    await postStatus(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'RESOLVED' }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );

    // First close with cost
    const closeRes1 = await postClose(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/close`, {
        method: 'POST',
        body: JSON.stringify({
          cost_items: [{ description: '수리비', amount: 50000 }],
        }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );
    expect(closeRes1.status).toBe(200);

    // Second close attempt must be rejected with 409 ALREADY_CLOSED
    const closeRes2 = await postClose(
      new NextRequest(`http://localhost/api/helpdesk/tickets/${ticket.id}/close`, {
        method: 'POST',
        body: JSON.stringify({
          cost_items: [{ description: '추가 수리비', amount: 30000 }],
        }),
      }),
      { params: Promise.resolve({ id: ticket.id }) }
    );
    expect(closeRes2.status).toBe(409);
    const closeData2 = await closeRes2.json();
    expect(closeData2.code).toBe('ALREADY_CLOSED');

    // Verify only 1 journal entry exists for this ticket
    const journalEntries = Object.entries(mockDb.store).filter(
      ([key, val]: [string, any]) =>
        key.startsWith('Companies/COMP_HD/JournalEntries/') &&
        val.ref_id === ticket.id
    );
    expect(journalEntries.length).toBe(1);
    expect(journalEntries[0][0]).toContain(`hd_${ticket.id}`);
  });
});
