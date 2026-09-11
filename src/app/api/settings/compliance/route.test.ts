import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));

import { complianceRegistry } from '@/lib/compliance/ValidationRegistry';
import { POST } from './route';

describe('POST /api/settings/compliance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('8. 🔴 미인증 요청: 401 반환, 검증 로직 미실행', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const validateAllSpy = vi.spyOn(complianceRegistry, 'validateAll');

    const req = new NextRequest('http://localhost/api/settings/compliance', {
      method: 'POST',
      body: JSON.stringify({
        tenantSettings: { overtime_premium_rate: 0.6 },
      }),
    });

    const response = await POST(req);
    expect(response.status).toBe(401);
    expect(validateAllSpy).not.toHaveBeenCalled();
  });

  it('9. 🔴 SUCCESS 응답 문구: "저장"이라는 단어로 저장됐다고 주장하지 않는다 (검증 전용)', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'test-uid',
      userData: { company_code: 'test-comp' },
    });

    const req = new NextRequest('http://localhost/api/settings/compliance', {
      method: 'POST',
      body: JSON.stringify({
        tenantSettings: {
          overtime_premium_rate: 0.6,
          candidate_retention_days: 300,
        },
      }),
    });

    const response = await POST(req);
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.status).toBe('SUCCESS');
    expect(json.message).not.toContain('저장되었습니다');
    expect(json.message).toBe('모든 규제 검증을 통과했습니다. (검증 전용 — 설정은 저장되지 않습니다)');
  });

  it('10. HARD_BLOCK: 기준 미달 시 기존대로 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'test-uid',
      userData: { company_code: 'test-comp' },
    });

    const req = new NextRequest('http://localhost/api/settings/compliance', {
      method: 'POST',
      body: JSON.stringify({
        tenantSettings: {
          overtime_premium_rate: 0.3, // 50% 미만으로 HARD_BLOCK 발생
        },
      }),
    });

    const response = await POST(req);
    expect(response.status).toBe(403);
    const json = await response.json();
    expect(json.status).toBe('BLOCKED');
  });
});
