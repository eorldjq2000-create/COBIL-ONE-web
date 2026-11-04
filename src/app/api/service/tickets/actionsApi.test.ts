import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as postAssign } from './[id]/assign/route';
import { POST as postParts } from './[id]/parts/route';
import { POST as postComplete } from './[id]/complete/route';
import { POST as postCharge } from './[id]/charge/route';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  assignServiceTicket: vi.fn(),
  addTicketParts: vi.fn(),
  completeServiceTicket: vi.fn(),
  chargeServiceTicket: vi.fn(),
  checkModuleEntitlement: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('@/lib/moduleEntitlement', () => ({
  checkModuleEntitlement: mocks.checkModuleEntitlement,
}));

vi.mock('@/services/service/ticketService', () => ({
  assignServiceTicket: mocks.assignServiceTicket,
  addTicketParts: mocks.addTicketParts,
  completeServiceTicket: mocks.completeServiceTicket,
  chargeServiceTicket: mocks.chargeServiceTicket,
}));

describe('Service Ticket Action API Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      error: null,
      uid: 'tech-user',
      userData: { company_code: 'COMP_TEST', user_name: '김기사', role: 'member' },
    });
    mocks.getAdminDb.mockReturnValue({});
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
  });

  it('POST /api/service/tickets/[id]/assign: 기사 배정 성공', async () => {
    mocks.assignServiceTicket.mockResolvedValue({ id: 't-1', status: 'ASSIGNED' });

    const req = new NextRequest('http://localhost:3000/api/service/tickets/t-1/assign', {
      method: 'POST',
      body: JSON.stringify({ assignee_uid: 'tech-user', assignee_name: '김기사' }),
    });
    const res = await postAssign(req, { params: { id: 't-1' } });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
  });

  it('POST /api/service/tickets/[id]/parts: 부품 추가 성공', async () => {
    mocks.addTicketParts.mockResolvedValue({ id: 't-1', status: 'IN_REPAIR' });

    const req = new NextRequest('http://localhost:3000/api/service/tickets/t-1/parts', {
      method: 'POST',
      body: JSON.stringify({
        warehouse_id: 'wh-1',
        parts: [{ item_id: 'part-1', qty: 2, unit_price: 15000 }],
      }),
    });
    const res = await postParts(req, { params: { id: 't-1' } });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
  });

  it('POST /api/service/tickets/[id]/complete: 수리 완료 처리 성공', async () => {
    mocks.completeServiceTicket.mockResolvedValue({ id: 't-1', status: 'DONE' });

    const req = new NextRequest('http://localhost:3000/api/service/tickets/t-1/complete', {
      method: 'POST',
      body: JSON.stringify({ labor_minutes: 90, labor_rate: 35000 }),
    });
    const res = await postComplete(req, { params: { id: 't-1' } });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
  });

  it('POST /api/service/tickets/[id]/charge: 마감 월 청구 시 409 반환', async () => {
    mocks.chargeServiceTicket.mockRejectedValue(new AccountingMonthLockedError('2026-10'));

    const req = new NextRequest('http://localhost:3000/api/service/tickets/t-1/charge', {
      method: 'POST',
      body: JSON.stringify({ billing_date: '2026-10-15' }),
    });
    const res = await postCharge(req, { params: { id: 't-1' } });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('MONTH_LOCKED');
  });

  it('POST /api/service/tickets/[id]/charge: 정상 청구 시 200 반환', async () => {
    mocks.chargeServiceTicket.mockResolvedValue({ id: 't-1', status: 'CLOSED', charge_total: 66000 });

    const req = new NextRequest('http://localhost:3000/api/service/tickets/t-1/charge', {
      method: 'POST',
      body: JSON.stringify({ billing_date: '2026-11-04' }),
    });
    const res = await postCharge(req, { params: { id: 't-1' } });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.ticket.status).toBe('CLOSED');
  });
});
