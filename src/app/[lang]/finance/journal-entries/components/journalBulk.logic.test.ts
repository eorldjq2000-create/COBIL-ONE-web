import { describe, it, expect, vi } from 'vitest';
import { chunkIds, bulkConfirm, describeFailures } from './journalBulk.logic';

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

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `id-${i}`, row_version: '1' }));

describe('bulkConfirm', () => {
  it('모두 200 성공 시 posted 및 skipped 합계를 정확히 계산한다', async () => {
    const mockPost = vi.fn().mockImplementation(async (chunk: { id: string }[]) => ({
      status: 200,
      body: {
        posted: chunk.slice(0, chunk.length - 5).map(i => i.id),
        failed: chunk.slice(chunk.length - 5).map(i => ({ id: i.id, code: 'JOURNAL_ALREADY_POSTED' })),
      },
    }));
    const result = await bulkConfirm(items(250), mockPost);
    expect(mockPost).toHaveBeenCalledTimes(3);
    expect(result.posted).toBe(235);
    expect(result.skipped).toBe(15);
    expect(result.unbalanced).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(result.stoppedReason).toBeNull();
  });

  it('차대 불일치 2건은 unbalanced 로 모으고 같은 묶음을 다시 보내지 않는다', async () => {
    const mockPost = vi.fn().mockResolvedValueOnce({
      status: 200,
      body: { posted: ['id-0', 'id-2'], failed: [
        { id: 'id-1', code: 'INVALID_JOURNAL' }, { id: 'id-3', code: 'INVALID_JOURNAL' }] },
    });
    const result = await bulkConfirm(items(4), mockPost);
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(result.posted).toBe(2);
    expect(result.unbalanced).toEqual(['id-1', 'id-3']);
    expect(result.stoppedReason).toBeNull();
  });

  it('409 응답이면 중단하고 stoppedReason 에 서버 error.message 를 쓴다', async () => {
    const mockPost = vi.fn().mockResolvedValueOnce({
      status: 409,
      body: { error: { code: 'CONFLICT', message: '같은 요청이 처리 중입니다' } },
    });
    const result = await bulkConfirm(items(150), mockPost);
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(result.posted).toBe(0);
    expect(result.stoppedReason).toBe('같은 요청이 처리 중입니다');
  });

  it('마감된 달 전표는 failed 에 PERIOD_CLOSED 로 남고 다음 묶음은 계속 보낸다', async () => {
    const mockPost = vi.fn()
      .mockImplementationOnce(async (chunk: { id: string }[]) => ({
        status: 200, body: { posted: [], failed: chunk.map(i => ({ id: i.id, code: 'PERIOD_CLOSED' })) },
      }))
      .mockImplementationOnce(async (chunk: { id: string }[]) => ({
        status: 200, body: { posted: chunk.map(i => i.id), failed: [] },
      }));
    const result = await bulkConfirm(items(150), mockPost);
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(result.posted).toBe(50);
    expect(result.failed).toHaveLength(100);
    expect(result.failed[0]).toEqual({ id: 'id-0', code: 'PERIOD_CLOSED' });
    expect(result.stoppedReason).toBeNull();
  });

  it('500 오류 시 즉시 중단하고 stoppedReason 설정', async () => {
    const mockPost = vi.fn().mockResolvedValueOnce({
      status: 500,
      body: { error: { code: 'INTERNAL_ERROR', message: '서버 내부 오류가 발생했습니다.' } },
    });
    const result = await bulkConfirm(items(2), mockPost);
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(result.posted).toBe(0);
    expect(result.stoppedReason).toBe('서버 내부 오류가 발생했습니다.');
  });

  it('빈 배열 전달 시 post 호출 0회', async () => {
    const mockPost = vi.fn();
    const result = await bulkConfirm([], mockPost);
    expect(mockPost).toHaveBeenCalledTimes(0);
    expect(result.posted).toBe(0);
    expect(result.skipped).toBe(0);
    expect(result.unbalanced).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(result.stoppedReason).toBeNull();
  });

  it('post 에 보내는 묶음은 id 와 row_version 을 함께 담고 중복 id 는 한 번만 보낸다', async () => {
    const mockPost = vi.fn().mockResolvedValue({ status: 200, body: { posted: ['a', 'b'], failed: [] } });
    await bulkConfirm([{ id: 'a', row_version: '1' }, { id: 'b', row_version: '2' }, { id: 'a', row_version: '1' }], mockPost);
    expect(mockPost.mock.calls[0][0]).toEqual([{ id: 'a', row_version: '1' }, { id: 'b', row_version: '2' }]);
  });
});

describe('describeFailures', () => {
  it('실패 코드별 건수를 한국어로 적고 모르는 코드는 코드 그대로 적는다', () => {
    expect(describeFailures([
      { id: 'x', code: 'PERIOD_CLOSED' }, { id: 'y', code: 'PERIOD_CLOSED' }, { id: 'z', code: 'WEIRD' },
    ])).toBe('마감된 달 2건, WEIRD 1건');
  });
});
