import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBulkTransactionPaste } from './useBulkTransactionPaste';
import { toast } from 'sonner';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

describe('useBulkTransactionPaste (준비 중 동작 검증)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('호출 시 toast.info 준비 중 안내 1회 노출', async () => {
    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: 'C1', selectedListId: 'wh-1' });
    await handleBulkPaste([{ item_name: '자재1', quantity: 1, type: 'IN' }]);

    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith('입출고 생성·엑셀 붙여넣기는 준비 중입니다.');
  });

  it('호출 시 API 호출(fetch) 0회', async () => {
    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: 'C1', selectedListId: 'wh-1' });
    await handleBulkPaste([
      { item_name: '자재1', quantity: 10, type: 'IN' },
      { item_name: '자재2', quantity: 5, type: 'OUT' },
    ]);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(0);
  });

  it('진행 상태(isProcessing)가 남지 않음 (항상 false)', async () => {
    const hook = useBulkTransactionPaste({ company_code: 'C1', selectedListId: 'wh-1' });
    expect(hook.isProcessing).toBe(false);

    await hook.handleBulkPaste([{ item_name: '자재1', quantity: 1, type: 'IN' }]);
    expect(hook.isProcessing).toBe(false);
  });

  it('연속 호출해도 예외가 발생하지 않고 각각 안내 노출', async () => {
    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: 'C1', selectedListId: 'wh-1' });

    await expect(Promise.all([
      handleBulkPaste([{ item_name: '자재1', quantity: 1, type: 'IN' }]),
      handleBulkPaste([{ item_name: '자재2', quantity: 2, type: 'OUT' }]),
      handleBulkPaste([]),
    ])).resolves.not.toThrow();

    expect(mockFetch).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledTimes(3);
  });
});
