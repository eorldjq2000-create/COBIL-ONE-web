import { describe, it, expect, vi } from 'vitest';
import { readBranchSwitch } from './serverScope';

describe('serverScope fail-closed (H1C)', () => {
  it('get 이 reject → true (fail-closed, 콘솔 에러 고정 문구 출력)', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const mockDb: any = {
      collection: () => ({
        doc: () => ({
          get: vi.fn().mockRejectedValue(new Error('Network error')),
        }),
      }),
    };

    const result = await readBranchSwitch(mockDb, 'COMP_1');
    expect(result).toBe(true);
    expect(consoleSpy).toHaveBeenCalledWith('[BRANCH_SWITCH] read failed');
    consoleSpy.mockRestore();
  });

  it('문서 없음 → false', async () => {
    const mockDb: any = {
      collection: () => ({
        doc: () => ({
          get: vi.fn().mockResolvedValue({ exists: false, data: () => null }),
        }),
      }),
    };

    const result = await readBranchSwitch(mockDb, 'COMP_1');
    expect(result).toBe(false);
  });

  it('"true" 문자열 → false', async () => {
    const mockDb: any = {
      collection: () => ({
        doc: () => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ branch_isolation: 'true' }),
          }),
        }),
      }),
    };

    const result = await readBranchSwitch(mockDb, 'COMP_1');
    expect(result).toBe(false);
  });

  it('cc \'\' → false (get 호출 0회)', async () => {
    const getFn = vi.fn();
    const mockDb: any = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: getFn,
        })),
      })),
    };

    const result = await readBranchSwitch(mockDb, '');
    expect(result).toBe(false);
    expect(mockDb.collection).not.toHaveBeenCalled();
    expect(getFn).not.toHaveBeenCalled();
  });
});
