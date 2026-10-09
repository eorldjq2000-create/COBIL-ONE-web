/**
 * 오프라인 동기화 대기열 중 화면에 표시할 미전송 항목만 필터링합니다.
 * 이미 서버로 전송 완료(_flushedAt 존재)된 항목은 제외하며,
 * 원본 배열 불변성 및 기존 순서를 유지합니다.
 */
export function visiblePendingQueue<T extends { _flushedAt?: number }>(queue: T[]): T[] {
  return queue.filter((item) => !item._flushedAt);
}
