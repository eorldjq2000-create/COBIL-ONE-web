/**
 * Firestore WriteBatch 청크 분할 계산 유틸
 * Firestore는 단일 batch당 최대 500개의 연산만 허용하므로,
 * 대용량 엑셀 데이터를 안전하게 분할(기본 400개 단위)하여 커밋할 수 있도록 돕습니다.
 */

export interface ChunkSlice<T> {
  chunkIndex: number;
  totalChunks: number;
  items: T[];
}

export function splitIntoChunks<T>(items: T[], chunkSize: number = 400): ChunkSlice<T>[] {
  if (!items || items.length === 0) return [];
  if (chunkSize <= 0) chunkSize = 400;

  const totalChunks = Math.ceil(items.length / chunkSize);
  const chunks: ChunkSlice<T>[] = [];

  for (let i = 0; i < totalChunks; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, items.length);
    chunks.push({
      chunkIndex: i + 1,
      totalChunks,
      items: items.slice(start, end),
    });
  }

  return chunks;
}
