// 에러 수집 전송 게이트: 같은 에러는 세션당 1회, 전체는 세션당 maxPerSession 회까지.
// 예전 "분당 5회"는 반복 렌더 에러 하나가 세션 내내 분마다 5건씩 보내 로그 쓰기 비용을 키웠다.
export function createErrorLogGate(maxPerSession = 20) {
  const seen = new Set<string>();
  return {
    shouldSend(key: string): boolean {
      if (seen.has(key) || seen.size >= maxPerSession) return false;
      seen.add(key);
      return true;
    },
  };
}
