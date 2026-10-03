import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchHrContext } from './domainContextFetchers';
import type { AppUser } from '@/contexts/AuthContext';

const mockGetDocs = vi.fn();
const mockCollection = vi.fn((_db: unknown, ...segments: string[]) => ({
  path: segments[segments.length - 1],
}));

vi.mock('firebase/firestore', () => ({
  collection: (...args: unknown[]) => mockCollection(args[0], ...(args.slice(1) as string[])),
  query: vi.fn(),
  where: vi.fn(),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
}));

vi.mock('@/lib/firebase', () => ({
  db: {},
}));

describe('fetchHrContext with Promise.allSettled', () => {
  const mockUser: AppUser = {
    uid: 'user-1',
    email: 'user1@cobil.com',
    company_code: 'COMP_001',
    company_name: '코빌원',
    role: 'staff',
    user_name: '홍길동',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Payrolls 거부 + LeaveRequests 성공 시 휴가 안내 포함된 문자열 반환', async () => {
    mockGetDocs.mockImplementation((col: { path: string }) => {
      if (col.path === 'Payrolls') {
        return Promise.reject(new Error('Permission denied: Missing Payroll read permission'));
      }
      if (col.path === 'LeaveRequests') {
        return Promise.resolve({
          docs: [
            {
              data: () => ({
                uid: 'user-1',
                user_name: '홍길동',
                status: 'PENDING',
              }),
            },
          ],
        });
      }
      return Promise.resolve({ docs: [] });
    });

    const hasPermission = vi.fn(() => false);
    const result = await fetchHrContext('COMP_001', mockUser, hasPermission);

    expect(result).toContain('휴가 신청 대기 건수: 1건');
    expect(result).toContain('내 급여 요약: 정보 없음');
  });

  it('둘 다 거부 시 빈 문자열 반환', async () => {
    mockGetDocs.mockImplementation(() => {
      return Promise.reject(new Error('Permission denied'));
    });

    const hasPermission = vi.fn(() => false);
    const result = await fetchHrContext('COMP_001', mockUser, hasPermission);

    expect(result).toBe('');
  });
});
