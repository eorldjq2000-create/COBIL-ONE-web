import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureAccount135 } from './ensureAccount135';

describe('ensureAccount135 branch_uid 격리 (BR-D2)', () => {
  let mockCreate: any;
  let mockGet135: any;
  let mockLimitGet: any;
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreate = vi.fn().mockResolvedValue(undefined);
    mockGet135 = vi.fn().mockResolvedValue({ exists: false });
    mockLimitGet = vi.fn().mockResolvedValue({ empty: false, docs: [{ id: '101' }] });

    mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((colName: string) => {
            if (colName === 'Accounts') {
              return {
                limit: vi.fn(() => ({ get: mockLimitGet })),
                doc: vi.fn((docId: string) => {
                  if (docId === '135') {
                    return { get: mockGet135, create: mockCreate };
                  }
                  return { get: vi.fn().mockResolvedValue({ exists: false }), create: vi.fn() };
                }),
              };
            }
            return {};
          }),
        })),
      })),
    };
  });

  it('(e) 마스터 계정과목 135 생성 시 branch_uid = 공통', async () => {
    await ensureAccount135(mockDb, 'COMPANY_A');
    expect(mockCreate).toHaveBeenCalledTimes(1);
    const createdData = mockCreate.mock.calls[0][0];
    expect(createdData.branch_uid).toBe('공통');
  });

  it('(f) 이미 135 문서가 존재하는 경우 쓰기 0', async () => {
    mockGet135.mockResolvedValue({ exists: true });
    await ensureAccount135(mockDb, 'COMPANY_A');
    expect(mockCreate).toHaveBeenCalledTimes(0);
  });

  it('필드 보존 확인: 맨 끝에 branch_uid 위치', async () => {
    await ensureAccount135(mockDb, 'COMPANY_A');
    const createdData = mockCreate.mock.calls[0][0];
    expect(createdData).toMatchObject({
      code: '135',
      name: '부가세대급금',
      type: 'ASSET',
      branch_uid: '공통',
    });
    const keys = Object.keys(createdData);
    expect(keys[keys.length - 1]).toBe('branch_uid');
  });
});
