import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureAccount135 } from './ensureAccount135';

describe('ensureAccount135', () => {
  let mockCreate: any;
  let mockGet135: any;
  let mockLimitGet: any;
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreate = vi.fn().mockResolvedValue(undefined);
    mockGet135 = vi.fn().mockResolvedValue({ exists: false });
    mockLimitGet = vi.fn().mockResolvedValue({ empty: true, docs: [] });

    mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((colName: string) => {
            if (colName === 'Accounts') {
              return {
                limit: vi.fn(() => ({
                  get: mockLimitGet,
                })),
                doc: vi.fn((docId: string) => {
                  if (docId === '135') {
                    return {
                      get: mockGet135,
                      create: mockCreate,
                    };
                  }
                  return {
                    get: vi.fn().mockResolvedValue({ exists: false }),
                    create: vi.fn().mockResolvedValue(undefined),
                  };
                }),
              };
            }
            return {};
          }),
        })),
      })),
    };
  });

  it('빈 Accounts → create 0회', async () => {
    mockLimitGet.mockResolvedValue({ empty: true, docs: [] });

    await ensureAccount135(mockDb, 'COMPANY_A');

    expect(mockLimitGet).toHaveBeenCalledTimes(1);
    expect(mockGet135).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('다른 계정만 있음 → create 1회', async () => {
    mockLimitGet.mockResolvedValue({ empty: false, docs: [{ id: '101' }] });
    mockGet135.mockResolvedValue({ exists: false });

    await ensureAccount135(mockDb, 'COMPANY_A');

    expect(mockLimitGet).toHaveBeenCalledTimes(1);
    expect(mockGet135).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        code: '135',
        name: '부가세대급금',
        type: 'ASSET',
        is_default: true,
        active: true,
      })
    );
  });

  it('이미 135 → 0회 (ALREADY_EXISTS 무시)', async () => {
    mockLimitGet.mockResolvedValue({ empty: false, docs: [{ id: '135' }] });
    mockGet135.mockResolvedValue({ exists: true });

    await ensureAccount135(mockDb, 'COMPANY_A');

    expect(mockLimitGet).toHaveBeenCalledTimes(1);
    expect(mockGet135).toHaveBeenCalledTimes(1);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('create 시 ALREADY_EXISTS 에러 발생 시 무시', async () => {
    mockLimitGet.mockResolvedValue({ empty: false, docs: [{ id: '101' }] });
    mockGet135.mockResolvedValue({ exists: false });
    const err: any = new Error('Document already exists');
    err.code = 6;
    mockCreate.mockRejectedValue(err);

    await expect(ensureAccount135(mockDb, 'COMPANY_A')).resolves.toBeUndefined();
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('전부 active:false → create 0', async () => {
    mockLimitGet.mockResolvedValue({
      empty: false,
      docs: [
        { id: '101', data: () => ({ active: false }) },
        { id: '102', data: () => ({ active: false }) },
      ],
    });

    await ensureAccount135(mockDb, 'COMPANY_A');

    expect(mockLimitGet).toHaveBeenCalledTimes(1);
    expect(mockGet135).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
