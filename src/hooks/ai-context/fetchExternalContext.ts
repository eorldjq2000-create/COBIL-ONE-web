// 타 지역 위경도 매핑 딕셔너리 (기상청 API 연계용)
const LOCATION_COORDS: Record<string, { lat: number; lon: number }> = {
  서울: { lat: 37.5665, lon: 126.9780 },
  부산: { lat: 35.1796, lon: 129.0756 },
  제주: { lat: 33.4996, lon: 126.5312 },
  대구: { lat: 35.8714, lon: 128.6014 },
  광주: { lat: 35.1595, lon: 126.8526 },
  대전: { lat: 36.3504, lon: 127.3845 },
  울산: { lat: 35.5389, lon: 129.3114 },
  인천: { lat: 37.4563, lon: 126.7052 }
};

export async function fetchExternalContext(userQuery: string): Promise<string> {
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
    let region = "서울";
    for (const loc of Object.keys(LOCATION_COORDS)) {
      if (userQuery.includes(loc)) {
        region = loc;
        break;
      }
    }
    
    try {
      const coord = LOCATION_COORDS[region];
      const res = await fetch(`/api/finance/weather?lat=${coord.lat}&lon=${coord.lon}`);
      if (res.ok) {
        const data = await res.json();
        externalContext += `* [실시간 날씨 - ${region}] 상태: ${data.status || '맑음'}, 온도: ${data.temp || 22}°C\n`;
      }
    } catch (e) {
      console.error("외부 날씨 RAG 실패:", e);
    }
  })());

  // 일반 실시간 검색
  promises.push((async () => {
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(userQuery)}`);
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
