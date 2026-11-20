import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { logPiiView, logPiiDownload, _resetViewCacheForTest } from './accessBeacon';
import { v2Fetch } from '@/lib/v2/client';
import { toast } from 'sonner';
import { exportStaffToExcel } from '@/components/staff/exportStaffExcel';

vi.mock('@/lib/v2/client', () => ({
  v2Fetch: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

describe('accessBeacon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetViewCacheForTest();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('logPiiView', () => {
    it('1. VIEW 성공 및 실패(500/네트워크) 시 throw 없음, 실패 시 토스트 0회', async () => {
      vi.mocked(v2Fetch).mockResolvedValueOnce(undefined);
      await expect(logPiiView('hr.staff', { ids: ['u1'] })).resolves.not.toThrow();
      expect(v2Fetch).toHaveBeenCalledTimes(1);
      expect(toast.error).not.toHaveBeenCalled();

      // 네트워크 오류
      _resetViewCacheForTest();
      vi.mocked(v2Fetch).mockRejectedValueOnce(new Error('Network Error'));
      await expect(logPiiView('hr.staff', { ids: ['u1'] })).resolves.not.toThrow();
      expect(toast.error).not.toHaveBeenCalled();

      // 500 오류
      _resetViewCacheForTest();
      vi.mocked(v2Fetch).mockRejectedValueOnce(new Error('500'));
      await expect(logPiiView('hr.staff', { ids: ['u1'] })).resolves.not.toThrow();
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('2. VIEW 10분 안 중복 제거 및 타이머 경과 후 재호출', async () => {
      vi.useFakeTimers();
      vi.mocked(v2Fetch).mockResolvedValue(undefined);

      // 같은 screen+ids 10분 안 2회 호출 -> v2Fetch 1회
      await logPiiView('hr.staff', { ids: ['u1', 'u2'] });
      await logPiiView('hr.staff', { ids: ['u1', 'u2'] });
      expect(v2Fetch).toHaveBeenCalledTimes(1);

      // 다른 ids -> 2회째 호출 발생
      await logPiiView('hr.staff', { ids: ['u3'] });
      expect(v2Fetch).toHaveBeenCalledTimes(2);

      // 10분(600,000ms) 경과 후 기존 ids 다시 호출 -> 3회째 호출 발생
      vi.advanceTimersByTime(10 * 60 * 1000 + 100);
      await logPiiView('hr.staff', { ids: ['u1', 'u2'] });
      expect(v2Fetch).toHaveBeenCalledTimes(3);
    });
  });

  describe('logPiiDownload', () => {
    it('3. DOWNLOAD 성공 시 true, 실패(500/네트워크) 시 false + 토스트 1회', async () => {
      vi.mocked(v2Fetch).mockResolvedValueOnce(undefined);
      const ok = await logPiiDownload('dl.staff', { ids: ['u1'], count: 1 });
      expect(ok).toBe(true);
      expect(toast.error).not.toHaveBeenCalled();

      // 500 응답
      vi.mocked(v2Fetch).mockRejectedValueOnce(new Error('500'));
      const fail500 = await logPiiDownload('dl.staff', { ids: ['u1'], count: 1 });
      expect(fail500).toBe(false);
      expect(toast.error).toHaveBeenCalledTimes(1);
      expect(toast.error).toHaveBeenCalledWith('다운로드 기록을 남기지 못해 다운로드를 중단했습니다. 잠시 후 다시 시도해 주세요.');

      vi.mocked(toast.error).mockClear();

      // 네트워크 오류
      vi.mocked(v2Fetch).mockRejectedValueOnce(new Error('Network Error'));
      const failNet = await logPiiDownload('dl.staff', { ids: ['u1'], count: 1 });
      expect(failNet).toBe(false);
      expect(toast.error).toHaveBeenCalledTimes(1);
    });

    it('4. ids 정규식 불일치 값 제외, 최대 50개 제한', async () => {
      vi.mocked(v2Fetch).mockResolvedValueOnce(undefined);
      const mixedIds = [
        'valid-id_123',
        'invalid id with space',
        'invalid@email.com',
        'a'.repeat(129), // 128자 초과
        'valid2',
      ];
      await logPiiDownload('dl.staff', { ids: mixedIds });
      expect(v2Fetch).toHaveBeenCalledTimes(1);
      const callBody = JSON.parse((vi.mocked(v2Fetch).mock.calls[0][1]?.body as string) || '{}');
      expect(callBody.ids).toEqual(['valid-id_123', 'valid2']);

      // 51개 입력 시 앞 50개만
      vi.mocked(v2Fetch).mockClear();
      vi.mocked(v2Fetch).mockResolvedValueOnce(undefined);
      const over50 = Array.from({ length: 55 }, (_, i) => `id_${i}`);
      await logPiiDownload('dl.staff', { ids: over50 });
      const callBody2 = JSON.parse((vi.mocked(v2Fetch).mock.calls[0][1]?.body as string) || '{}');
      expect(callBody2.ids).toHaveLength(50);
      expect(callBody2.ids[0]).toBe('id_0');
      expect(callBody2.ids[49]).toBe('id_49');
    });

    it('5. exportStaffExcel 통합: logPiiDownload false 면 엑셀/파일 생성 중단', async () => {
      vi.mocked(v2Fetch).mockRejectedValueOnce(new Error('500'));
      const createObjectURLSpy = vi.fn();
      global.URL.createObjectURL = createObjectURLSpy;

      await exportStaffToExcel([{ uid: 'u1', user_name: '홍길동', email: 'test@example.com' } as any]);

      expect(v2Fetch).toHaveBeenCalledTimes(1);
      expect(createObjectURLSpy).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith('다운로드 기록을 남기지 못해 다운로드를 중단했습니다. 잠시 후 다시 시도해 주세요.');
    });

    it('6. PGR146 기록은 v2 경로로 보낸다', async () => {
      vi.mocked(v2Fetch).mockResolvedValueOnce(undefined);
      await logPiiDownload('dl.staff', { ids: ['a1'] });
      expect(vi.mocked(v2Fetch).mock.calls[0][0]).toBe('/api/v2/operations/access-logs/client-events');
    });
  });
});
