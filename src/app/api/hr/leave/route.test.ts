import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  requestLeave: vi.fn(),
  prepareLeaveRequest: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/hr.service', () => ({
  hrService: { requestLeave: mocks.requestLeave },
}));
vi.mock('@/services/leave/prepareLeaveRequest', () => ({
  prepareLeaveRequest: mocks.prepareLeaveRequest,
}));

import { POST } from './route';

describe('HR Tab Route /api/hr/leave', () => {
  const company_code = 'COMP-A';
  const uid = 'emp-1';
  const userData = { uid, company_code, user_name: '홍길동', role: 'member' };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. dry_run: true인 경우 requestLeave 0회 호출 및 요약 반환 (200)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid, userData, status: 200 });
    mocks.prepareLeaveRequest.mockResolvedValue({
      dry_run: true,
      data: { uid, type: 'ANNUAL_DAY', leave_hours: 8 },
      summary: {
        bucket: 'ANNUAL',
        leave_hours: 8,
        remaining_after: 80,
        excluded_holidays: [],
        holiday_check: 'COMPLETED',
      },
    });

    const req = new NextRequest('http://localhost:3000/api/hr/leave', {
      method: 'POST',
      body: JSON.stringify({
        type: 'ANNUAL_DAY',
        start_date: '2026-10-01',
        end_date: '2026-10-01',
        dry_run: true,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.dry_run).toBe(true);
    expect(body.leave_hours).toBe(8);
    expect(body.remaining_after).toBe(80);
    expect(mocks.requestLeave).toHaveBeenCalledTimes(0);
  });

  it('2. 유효성 검증 실패(잔여 부족 또는 형식 오류 등) 시 거부 및 requestLeave 0회 호출', async () => {
    mocks.verifyUser.mockResolvedValue({ uid, userData, status: 200 });
    const err: any = new Error('잔여 연차/월차가 부족합니다.');
    err.status = 400;
    mocks.prepareLeaveRequest.mockRejectedValue(err);

    const req = new NextRequest('http://localhost:3000/api/hr/leave', {
      method: 'POST',
      body: JSON.stringify({
        type: 'ANNUAL_DAY',
        start_date: '2026-10-01',
        end_date: '2026-10-10',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.requestLeave).toHaveBeenCalledTimes(0);
  });

  it('3. 미인증 사용자 요청 시 401 및 requestLeave 0회 호출', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });

    const req = new NextRequest('http://localhost:3000/api/hr/leave', {
      method: 'POST',
      body: JSON.stringify({
        type: 'ANNUAL_DAY',
        start_date: '2026-10-01',
        end_date: '2026-10-01',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mocks.requestLeave).toHaveBeenCalledTimes(0);
  });

  it('4. 정상 신청 시 화이트리스트 필드만 전달하여 requestLeave 1회 호출 및 200 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ uid, userData, status: 200 });
    const preparedData = {
      uid,
      employee_name: '홍길동',
      type: 'ANNUAL_DAY',
      leave_bucket: 'ANNUAL',
      leave_hours: 8,
      start_date: '2026-10-01',
      end_date: '2026-10-01',
      reason: '개인 사정',
      status: 'PENDING',
      holiday_check: 'COMPLETED',
    };
    mocks.prepareLeaveRequest.mockResolvedValue({
      dry_run: false,
      data: preparedData,
      summary: { bucket: 'ANNUAL', leave_hours: 8, remaining_after: 80, excluded_holidays: [], holiday_check: 'COMPLETED' },
    });
    mocks.requestLeave.mockResolvedValue({ id: 'leave-req-999' });

    const req = new NextRequest('http://localhost:3000/api/hr/leave', {
      method: 'POST',
      body: JSON.stringify({
        type: 'ANNUAL_DAY',
        start_date: '2026-10-01',
        end_date: '2026-10-01',
        reason: '개인 사정',
        hacker_field: 'INJECTED_VALUE',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.id).toBe('leave-req-999');

    expect(mocks.requestLeave).toHaveBeenCalledTimes(1);
    expect(mocks.requestLeave).toHaveBeenCalledWith(company_code, preparedData);
    const passedData = mocks.requestLeave.mock.calls[0][1];
    expect(passedData.hacker_field).toBeUndefined();
    expect(passedData.uid).toBe(uid);
    expect(passedData.type).toBe('ANNUAL_DAY');
    expect(passedData.holiday_check).toBe('COMPLETED');
  });
});
