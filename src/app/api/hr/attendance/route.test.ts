import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  punchAttendance: vi.fn(),
  isAllowedOrigin: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/hr.service', () => ({
  hrService: { punchAttendance: mocks.punchAttendance },
}));
vi.mock('@/lib/security/originGuard', () => ({
  isAllowedOrigin: mocks.isAllowedOrigin,
}));

import { POST } from './route';

const authedSession = {
  status: 200,
  uid: 'USR_01',
  userData: { company_code: 'COMP_A', user_name: '홍길동', role: 'member' },
};

describe('POST /api/hr/attendance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.verifyUser.mockResolvedValue(authedSession);
    mocks.punchAttendance.mockResolvedValue({ id: 'ATT_123' });
  });

  const createReq = (body: any, origin = 'http://localhost:3000') =>
    new NextRequest('http://localhost:3000/api/hr/attendance', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify(body),
    });

  it('비허용 origin 요청 시 CSRF 방어로 403을 반환하고 서비스를 호출하지 않는다', async () => {
    mocks.isAllowedOrigin.mockReturnValue(false);

    const req = createReq({ type: 'CLOCK_IN' }, 'http://malicious.site');
    const res = await POST(req);

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('CSRF');
    expect(mocks.punchAttendance).not.toHaveBeenCalled();
  });

  it('미인증 사용자는 401을 반환하고 서비스를 호출하지 않는다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = createReq({ type: 'CLOCK_IN' });
    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(mocks.punchAttendance).not.toHaveBeenCalled();
  });

  it('verifyUser가 status 200이어도 company_code가 없으면 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'USR_01',
      userData: { user_name: '무소속' },
    });

    const req = createReq({ type: 'CLOCK_IN' });
    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(mocks.punchAttendance).not.toHaveBeenCalled();
  });

  it('verifyUser의 uid가 없으면 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A' },
    });

    const req = createReq({ type: 'CLOCK_IN' });
    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(mocks.punchAttendance).not.toHaveBeenCalled();
  });

  it.skip('BUG: 필수값(punch type/근태 구분 등) 누락 시 400 차단 및 쓰기 0회여야 하나 라우트 입력 검증 없이 서비스를 호출함 (src/app/api/hr/attendance/route.ts:29-35)', async () => {
    // 기대: 본문이 비어있거나 필수값 누락 시 라우트 계층에서 400 반환 및 서비스 호출 0회여야 함.
    // 실제: 라우트에서 스키마 검증 없이 body를 그대로 서비스로 전달하여 200이 반환됨.
    const req = createReq({});
    const res = await POST(req);

    expect(res.status).toBe(400);
    expect(mocks.punchAttendance).not.toHaveBeenCalled();
  });

  it('테넌트 격리: body에 다른 company_code를 주입해도 세션의 company_code를 서비스 인자로 전달한다', async () => {
    const req = createReq({ company_code: 'HACKER_CORP', branch_id: 'BR_01' });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mocks.punchAttendance).toHaveBeenCalledWith(
      'COMP_A',
      expect.objectContaining({ uid: 'USR_01', branch_id: 'BR_01' })
    );
  });

  it('타인 사칭 방지: body에 타인 uid를 주입해도 세션의 uid로 강제 덮어쓴다', async () => {
    const req = createReq({ uid: 'SPOOFED_UID', employee_name: '도용' });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mocks.punchAttendance).toHaveBeenCalledWith(
      'COMP_A',
      expect.objectContaining({ uid: 'USR_01' })
    );
  });

  it('정상 타종 요청 시 200 반환 및 생성된 ID를 응답한다', async () => {
    const req = createReq({ branch_id: 'MAIN_BRANCH' });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ success: true, id: 'ATT_123' });
    expect(mocks.punchAttendance).toHaveBeenCalledTimes(1);
  });

  it('서비스에서 Unauthorized 오류 발생 시 401을 반환한다', async () => {
    mocks.punchAttendance.mockRejectedValue(new Error('Unauthorized'));

    const req = createReq({ branch_id: 'MAIN' });
    const res = await POST(req);

    expect(res.status).toBe(401);
  });

  it('서비스 내부 오류 발생 시 500 에러를 반환한다', async () => {
    mocks.punchAttendance.mockRejectedValue(new Error('DB_CONN_FAIL'));

    const req = createReq({ branch_id: 'MAIN' });
    const res = await POST(req);

    expect(res.status).toBe(500);
  });
});
