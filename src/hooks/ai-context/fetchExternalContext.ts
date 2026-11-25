import { findRegionByName, DEFAULT_WEATHER_REGION } from '@/lib/weather/regions';
import { apiFetch } from '@/lib/apiClient';
import { isLocalInstallMode } from '@/lib/local/localMode';

export async function fetchExternalContext(userQuery: string): Promise<string> {
  if (isLocalInstallMode()) return "";
  let externalContext = "";
  const promises: Promise<void>[] = [];

  // 환율 수급
  promises.push((async () => {
    try {
      const res = await fetch("https://open.er-api.com/v6/latest/USD", {
        signal: AbortSignal.timeout(5000)
      });
      if (res.ok) {
        const data = await res.json();
        const krwRate = data.rates?.KRW || 1320;
        externalContext += `* [실시간 환율] 1달러 = ${krwRate.toFixed(2)}원\n`;
      }
    } catch (e) {
      console.error("외부 환율 RAG 실패:", e);
    }
  })());

  // 날씨 수급 (인천 항구 등 날씨 분석)
  promises.push((async () => {
    const matched = findRegionByName(userQuery);
    const regionCode = matched ? matched.code : DEFAULT_WEATHER_REGION;
    const regionName = matched ? matched.name : '서울';

    try {
      const res = await fetch(`/api/finance/weather?region=${encodeURIComponent(regionCode)}`);
      if (res.ok) {
        const data = await res.json();
        externalContext += `* [실시간 날씨 - ${regionName}] 상태: ${data.status || '맑음'}, 온도: ${data.temp || 22}°C\n`;
      }
    } catch (e) {
      console.error("외부 날씨 RAG 실패:", e);
    }
  })());

  // 일반 실시간 검색
  promises.push((async () => {
    try {
      const res = await apiFetch(`/api/search?q=${encodeURIComponent(userQuery)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.results && data.results.length > 0) {
          externalContext += `* [인터넷 검색 결과]\n${data.results.map((r: string, idx: number) => `  - ${idx + 1}. ${r}`).join("\n")}\n`;
        }
      }
    } catch (e) {
      console.error("외부 검색 RAG 실패:", e);
    }
  })());

  await Promise.all(promises);
  return externalContext;
}
