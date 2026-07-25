import axios, { AxiosRequestConfig, AxiosResponse } from 'axios';

/**
 * 지수 백오프 기반 재시도 로직이 포함된 Axios 요청 함수
 */
export async function fetchWithRetry<T = any>(
  config: AxiosRequestConfig,
  retries = 3,
  delay = 1000
): Promise<AxiosResponse<T>> {
  try {
    return await axios({
      ...config,
      timeout: 30000, // 30초 타임아웃
      headers: {
        ...config.headers,
      },
    });
  } catch (error: any) {
    const isNetworkError =
      error.code === 'EPROTO' ||
      error.code === 'ECONNRESET' ||
      error.code === 'ETIMEDOUT' ||
      (error.response && error.response.status >= 500) ||
      error.message?.includes('EPROTO') ||
      error.message?.includes('fetch failed');

    if (retries > 0 && isNetworkError) {
      console.warn("[Upstage API Retry] 남은 재시도 횟수: ${retries}, 대기시간: ${delay}ms, 에러: ${error.message}");
      await new Promise((resolve) => setTimeout(resolve, delay));
      return fetchWithRetry(config, retries - 1, delay * 2);
    }
    throw error;
  }
}
