/** 루프백(127.0.0.1·localhost·[::1]) 전용 fetch — 같은 PC 의 로컬 AI 엔진하고만 말한다. */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

export async function loopbackFetch(url: string, init?: RequestInit): Promise<Response> {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    // 잘못된 주소는 아래에서 거부한다
  }
  if (!LOOPBACK_HOSTS.has(host)) throw new Error(`OUTBOUND_BLOCKED_HOST: ${host || 'invalid-url'}`);
  return fetch(url, init);
}
