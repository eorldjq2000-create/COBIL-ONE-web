import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  adminDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: mocks.adminDb,
}));

import { generateHrSnapshot } from './hr-snapshot.service';

describe('HR Snapshot Recursion Guardrails (generateHrSnapshot)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('전월·전전월 스냅샷 없음 → 호출 최대 2회 (자기 + 전월)', async () => {
    const writtenSnapshots: string[] = [];

    const companyData = {
      created_at: '2024-01-01',
    };

    const emptySnap = { docs: [], size: 0, forEach: vi.fn() };

    mocks.adminDb.collection.mockImplementation((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn((cCode: string) => ({
            get: vi.fn().mockResolvedValue({
              exists: true,
              data: () => companyData,
            }),
            collection: vi.fn((subCol: string) => {
              if (subCol === 'hr_snapshots') {
                return {
                  doc: vi.fn((docId: string) => ({
                    get: vi.fn().mockResolvedValue({ exists: false }),
                    set: vi.fn().mockImplementation((data: any) => {
                      writtenSnapshots.push(docId);
                      return Promise.resolve();
                    }),
                  })),
                };
              }
              // Payrolls, Attendance, LeaveRequests
              return {
                where: vi.fn().mockReturnThis(),
                get: vi.fn().mockResolvedValue(emptySnap),
              };
            }),
          })),
        };
      }
      if (colName === 'Users') {
        return {
          where: vi.fn().mockReturnThis(),
          get: vi.fn().mockResolvedValue(emptySnap),
        };
      }
      return {};
    });

    await generateHrSnapshot('COMP-A', '2026-09');

    // 최대 2회(2026-09, 2026-08)만 기록되고, 2026-07로는 무한 재귀하지 않음
    expect(writtenSnapshots).toEqual(['2026-09', '2026-08']);
  });

  it('회사 생성월 이전 → 0회 (실행 중단 및 쓰기 0회)', async () => {
    const writtenSnapshots: string[] = [];

    const companyData = {
      created_at: '2026-09-15', // 회사 생성월: 2026-09
    };

    mocks.adminDb.collection.mockImplementation((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({
              exists: true,
              data: () => companyData,
            }),
            collection: vi.fn(() => ({
              doc: vi.fn((docId: string) => ({
                set: vi.fn().mockImplementation(() => {
                  writtenSnapshots.push(docId);
                  return Promise.resolve();
                }),
              })),
            })),
          })),
        };
      }
      return {};
    });

    // 2026-08은 회사 생성월(2026-09) 이전이므로 0회
    await generateHrSnapshot('COMP-A', '2026-08');

    expect(writtenSnapshots).toHaveLength(0);
  });
});
