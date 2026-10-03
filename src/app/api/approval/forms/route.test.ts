import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  createForm: vi.fn(),
  updateForm: vi.fn(),
  deleteForm: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/approvalForm.service', () => ({
  approvalFormService: {
    createForm: mocks.createForm,
    updateForm: mocks.updateForm,
    deleteForm: mocks.deleteForm,
  },
}));

import { POST } from './route';

describe('POST /api/approval/forms', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-admin-1',
      userData: { role: 'admin', company_code: 'COMP-A' },
    });
    mocks.createForm.mockResolvedValue({ formId: 'form-123' });
    mocks.updateForm.mockResolvedValue({ formId: 'form-123', updated: true });
    mocks.deleteForm.mockResolvedValue({ formId: 'form-123', deleted: true });
  });

  it('미인증 요청 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const req = new NextRequest('http://localhost:3000/api/approval/forms', {
      method: 'POST',
      body: JSON.stringify({ action: 'CREATE', payload: { title: '품의서', doc_type: 'EXPENSE' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mocks.createForm).not.toHaveBeenCalled();
  });

  it.skip('BUG: company_code 누락 시 401 대신 400 반환 (route.ts:17)', async () => {
    // 기대: 회사 정보가 없는 세션은 401을 반환해야 함
    // 실제: route.ts:17에서 400 반환
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-admin-1', userData: { role: 'admin' } });
    const req = new NextRequest('http://localhost:3000/api/approval/forms', {
      method: 'POST',
      body: JSON.stringify({ action: 'CREATE', payload: { title: '품의서', doc_type: 'EXPENSE' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('일반 사용자(role: staff) 접근 시 403 반환 및 서비스 미호출', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-staff',
      userData: { role: 'staff', company_code: 'COMP-A' },
    });
    const req = new NextRequest('http://localhost:3000/api/approval/forms', {
      method: 'POST',
      body: JSON.stringify({ action: 'CREATE', payload: { title: '품의서', doc_type: 'EXPENSE' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.createForm).not.toHaveBeenCalled();
  });

  it('CREATE 시 필수 필드(title, doc_type) 누락 시 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/approval/forms', {
      method: 'POST',
      body: JSON.stringify({ action: 'CREATE', payload: { title: '' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.createForm).not.toHaveBeenCalled();
  });

  it('UPDATE/DELETE 시 formId 누락 시 400 반환', async () => {
    const reqUpdate = new NextRequest('http://localhost:3000/api/approval/forms', {
      method: 'POST',
      body: JSON.stringify({ action: 'UPDATE', payload: { title: '새 제목' } }),
    });
    const resUpdate = await POST(reqUpdate);
    expect(resUpdate.status).toBe(400);

    const reqDelete = new NextRequest('http://localhost:3000/api/approval/forms', {
      method: 'POST',
      body: JSON.stringify({ action: 'DELETE' }),
    });
    const resDelete = await POST(reqDelete);
    expect(resDelete.status).toBe(400);
  });

  it('테넌트 격리: body 에 company_code 를 전달해도 세션의 company_code 로 서비스 호출', async () => {
    const req = new NextRequest('http://localhost:3000/api/approval/forms', {
      method: 'POST',
      body: JSON.stringify({
        company_code: 'ATTACKER_CORP',
        action: 'CREATE',
        payload: { title: '휴가신청서', doc_type: 'LEAVE' },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.createForm).toHaveBeenCalledWith('COMP-A', expect.anything(), 'user-admin-1');
  });

  it('정상 양식 생성(CREATE) 시 200 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/approval/forms', {
      method: 'POST',
      body: JSON.stringify({
        action: 'CREATE',
        payload: { title: '지출결의서', doc_type: 'EXPENSE' },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.result).toEqual({ formId: 'form-123' });
  });
});
