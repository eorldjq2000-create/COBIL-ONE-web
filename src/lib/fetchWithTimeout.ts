/**
 * 외부 서드파티 HTTP 호출 전용 타임아웃 래퍼 유틸
 * 서버리스 환경에서 무한 행(Hanging) 락을 방지하기 위해 기본 10초 타임아웃을 강제합니다.
 */
export async function fetchWithTimeout(
  url: string | URL | Request,
  options: RequestInit = {},
  timeoutMs: number = 10000
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);

  // 기존 signal이 전달된 경우 병합
  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort());
  }

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    return response;
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      throw new Error(`[HTTP_TIMEOUT] Request to ${url.toString()} timed out after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(id);
  }
}
