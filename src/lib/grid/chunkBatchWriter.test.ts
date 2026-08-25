import { describe, it, expect } from 'vitest';
import { splitIntoChunks } from './chunkBatchWriter';

describe('chunkBatchWriter (Firestore 500 Limit Chunking)', () => {
  it('1,000건의 데이터를 400개 단위 3개 청크로 정확히 분할한다', () => {
    const data = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1 }));
    const chunks = splitIntoChunks(data, 400);

    expect(chunks.length).toBe(3);
    expect(chunks[0].items.length).toBe(400);
    expect(chunks[0].chunkIndex).toBe(1);
    expect(chunks[0].totalChunks).toBe(3);

    expect(chunks[1].items.length).toBe(400);
    expect(chunks[1].chunkIndex).toBe(2);

    expect(chunks[2].items.length).toBe(200);
    expect(chunks[2].chunkIndex).toBe(3);
  });

  it('데이터가 비어있는 경우 빈 배열을 반환한다', () => {
    expect(splitIntoChunks([])).toEqual([]);
  });

  it('chunkSize 이하인 경우 1개의 청크로 반환한다', () => {
    const data = [{ id: 1 }, { id: 2 }];
    const chunks = splitIntoChunks(data, 400);

    expect(chunks.length).toBe(1);
    expect(chunks[0].items.length).toBe(2);
    expect(chunks[0].totalChunks).toBe(1);
  });
});
