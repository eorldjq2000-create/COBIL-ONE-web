import { describe, it, expect, vi } from 'vitest';
import { chunkIds, bulkConfirm } from './journalBulk.logic';

describe('chunkIds', () => {
  it('250건을 100, 100, 50으로 분할한다', () => {
    const ids = Array.from({ length: 250 }, (_, i) => `id-${i}`);
    const chunks = chunkIds(ids, 100);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(100);
    expect(chunks[2]).toHaveLength(50);
  });

  it('중복 id를 제거하고 순서를 유지한다', () => {
    const ids = ['a', 'b', 'a', 'c', 'b', 'd'];
    const chunks = chunkIds(ids, 100);
    expect(chunks).toEqual([['a', 'b', 'c', 'd']]);
  });

  it('빈 배열일 때 빈 배열을 반환한다', () => {
    expect(chunkIds([])).toEqual([]);
  });
});

describe('bulkConfirm', () => {
  it('모두 200 성공 시 posted 및 skipped 합계를 정확히 계산한다', () => {
    return (async () => {
      const ids = Array.from({ length: 250 }, (_, i) => `id-${i}`);
      const mockPost = vi.fn().mockImplementation(async (chunk: string[]) => {
        return {
          status: 200,
          body: {
            updated: chunk.slice(0, chunk.length - 5),
            skipped: chunk.slice(chunk.length - 5),
          },
        };
      });

      const result = await bulkConfirm(ids, mockPost);
      expect(mockPost).toHaveBeenCalledTimes(3);
      expect(result.posted).toBe(235);
      expect(result.skipped).toBe(15);
      expect(result.unbalanced).toEqual([]);
      expect(result.stoppedReason).toBeNull();
    })();
  });

  it('불일치 2건 섞인 묶음: 2건 빼고 재시도 1회 실행 후 posted 반영 및 unbalanced 2건 수집', () => {
    return (async () => {
      const ids = ['j-1', 'j-2', 'j-3', 'j-4'];
      const mockPost = vi
        .fn()
        .mockResolvedValueOnce({
          status: 409,
          body: {
            error: '차변과 대변 불일치',
            unbalanced_ids: ['j-2', 'j-4'],
          },
        })
        .mockResolvedValueOnce({
          status: 200,
          body: {
            updated: ['j-1', 'j-3'],
            skipped: [],
          },
        });

      const result = await bulkConfirm(ids, mockPost);
      expect(mockPost).toHaveBeenCalledTimes(2);
      expect(mockPost).toHaveBeenNthCalledWith(1, ['j-1', 'j-2', 'j-3', 'j-4']);
      expect(mockPost).toHaveBeenNthCalledWith(2, ['j-1', 'j-3']);
      expect(result.posted).toBe(2);
      expect(result.skipped).toBe(0);
      expect(result.unbalanced).toEqual(['j-2', 'j-4']);
      expect(result.stoppedReason).toBeNull();
    })();
  });

  it('재시도도 409면 그 묶음 중단하고 stoppedReason에 서버 error 설정', () => {
    return (async () => {
      const ids = ['j-1', 'j-2', 'j-3'];
      const mockPost = vi
        .fn()
        .mockResolvedValueOnce({
          status: 409,
          body: {
            error: '차변 대변 불일치',
            unbalanced_ids: ['j-3'],
          },
        })
        .mockResolvedValueOnce({
          status: 409,
          body: {
            error: '재시도 실패 - 다른 오류',
          },
        });

      const result = await bulkConfirm(ids, mockPost);
      expect(mockPost).toHaveBeenCalledTimes(2);
      expect(result.posted).toBe(0);
      expect(result.unbalanced).toEqual(['j-3']);
      expect(result.stoppedReason).toBe('재시도 실패 - 다른 오류');
    })();
  });

  it('마감월 409 시 이후 묶음 post 0회 호출하고 중단', () => {
    return (async () => {
      const ids = Array.from({ length: 150 }, (_, i) => `id-${i}`);
      const mockPost = vi.fn().mockResolvedValueOnce({
        status: 409,
        body: {
          code: 'ACCOUNTING_MONTH_LOCKED',
          error: '2026-09은 회계 마감된 달입니다',
        },
      });

      const result = await bulkConfirm(ids, mockPost);
      expect(mockPost).toHaveBeenCalledTimes(1);
      expect(result.posted).toBe(0);
      expect(result.stoppedReason).toBe('2026-09은 회계 마감된 달입니다');
    })();
  });

  it('500 오류 시 즉시 중단하고 stoppedReason 설정', () => {
    return (async () => {
      const ids = ['id-1', 'id-2'];
      const mockPost = vi.fn().mockResolvedValueOnce({
        status: 500,
        body: {
          error: '서버 내부 오류가 발생했습니다.',
        },
      });

      const result = await bulkConfirm(ids, mockPost);
      expect(mockPost).toHaveBeenCalledTimes(1);
      expect(result.posted).toBe(0);
      expect(result.stoppedReason).toBe('서버 내부 오류가 발생했습니다.');
    })();
  });

  it('빈 배열 전달 시 post 호출 0회', () => {
    return (async () => {
      const mockPost = vi.fn();
      const result = await bulkConfirm([], mockPost);
      expect(mockPost).toHaveBeenCalledTimes(0);
      expect(result.posted).toBe(0);
      expect(result.skipped).toBe(0);
      expect(result.unbalanced).toEqual([]);
      expect(result.stoppedReason).toBeNull();
    })();
  });
});
