import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getTickets, POST as postTicket } from './route';
import { GET as getWarranty } from '../warranty/route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  createServiceTicket: vi.fn(),
  getTicketList: vi.fn(),
  checkSerialWarranty: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('@/services/service/ticketService', () => ({
  createServiceTicket: mocks.createServiceTicket,
  getTicketList: mocks.getTicketList,
  checkSerialWarranty: mocks.checkSerialWarranty,
}));

describe('Service Ticket API Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      error: null,
      uid: 'user-test-1',
      userData: { company_code: 'COMP_TEST', user_name: '테스터', role: 'admin' },
    });
    mocks.getAdminDb.mockReturnValue({});
  });

  it('GET /api/service/tickets: 목록 조회 성공 시 tickets 배열 반환', async () => {
    mocks.getTicketList.mockResolvedValue([
      { id: 't-1', no: 'AS-20261104-0001', status: 'RECEIVED' },
    ]);

    const req = new NextRequest('http://localhost:3000/api/service/tickets?status=RECEIVED');
    const res = await getTickets(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.tickets.length).toBe(1);
  });

  it('POST /api/service/tickets: 필수 필드 누락 시 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/service/tickets', {
      method: 'POST',
      body: JSON.stringify({ symptom: '고장' }), // client_id, item_id 누락
    });
    const res = await postTicket(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('입력값이 올바르지 않습니다.');
  });

  it('POST /api/service/tickets: 정상 접수 시 201 및 생성된 티켓 반환', async () => {
    mocks.createServiceTicket.mockResolvedValue({
      id: 't-new',
      no: 'AS-20261104-0002',
      status: 'RECEIVED',
      client_id: 'c-1',
      item_id: 'i-1',
    });

    const req = new NextRequest('http://localhost:3000/api/service/tickets', {
      method: 'POST',
      body: JSON.stringify({
        client_id: 'c-1',
        item_id: 'i-1',
        symptom: '전원 불량',
        serial: 'SN-999',
      }),
    });
    const res = await postTicket(req);
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.ticket.no).toBe('AS-20261104-0002');
  });

  it('GET /api/service/warranty: 시리얼 전달 시 보증 판정 결과 반환', async () => {
    mocks.checkSerialWarranty.mockResolvedValue({
      warranty: 'IN',
      serialData: { warranty_until: '2027-12-31' },
    });

    const req = new NextRequest('http://localhost:3000/api/service/warranty?serial=SN-1234');
    const res = await getWarranty(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.warranty).toBe('IN');
  });
});
