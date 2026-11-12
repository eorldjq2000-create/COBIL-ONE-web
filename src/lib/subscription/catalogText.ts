// 카탈로그 데이터(모듈·연결)의 키를 번역한다. 사전에 없으면 대체 문구. 동적 키 번역은 이 함수 한 곳에서만 한다.
export function catalogText(t: (key: string) => string, key: string | undefined, fallback: string): string {
  if (!key) return fallback;
  const v = t(key);
  return v !== key ? v : fallback;
}
