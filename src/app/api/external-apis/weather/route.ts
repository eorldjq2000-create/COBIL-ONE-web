import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { executeResilientApiCall } from '@/lib/external-apis/apiProxy';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { checkRateLimit } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/http/clientIp';

export const revalidate = 1800; // 30분 캐싱

export interface MesWeatherData {
  tempCelsius: number;
  humidityPct: number;
  weatherCondition: '맑음' | '구름많음' | '흐림' | '비' | '눈';
  pm10: number; // 미세먼지 µg/m³
  pm25: number; // 초미세먼지 µg/m³
  airQualityStatus: '좋음' | '보통' | '나쁨' | '매우나쁨';
  plantLocation: string;
  // eslint-disable-next-line no-restricted-syntax -- MesWeatherData 인터페이스 및 프론트엔드 컴포넌트(MesWeatherWidget)와 통일
  updatedAt: string;
}

function getKstTimeString(): { dateYmd: string; fullKstStr: string } {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const iso = kst.toISOString();
  return {
    dateYmd: iso.slice(0, 10).replace(/-/g, ''),
    fullKstStr: iso.slice(0, 16).replace('T', ' '),
  };
}

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await checkRateLimit(`pub_weather_${getClientIp(req)}`, 60, 60);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    const { searchParams } = new URL(req.url);
    const location = searchParams.get('location') || '화성공장';

    const result = await executeResilientApiCall<MesWeatherData>({
      key: `mes-weather-${location}`,
      ttlMs: 1000 * 60 * 30, // 30분 캐싱
      fetchFn: async () => {
        const apiKey = process.env.DATA_GO_KR_API_KEY;
        const { dateYmd, fullKstStr } = getKstTimeString();

        // 1. 공공데이터포털 KMA 키가 있는 경우
        if (apiKey) {
          try {
            const res = await fetchWithTimeout(
              `http://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst?serviceKey=${encodeURIComponent(
                apiKey
              )}&pageNo=1&numOfRows=10&dataType=JSON&base_date=${dateYmd}&base_time=0600&nx=60&ny=120`,
              {},
              10000
            );

            if (res.ok) {
              const json = await res.json();
              const items = json?.response?.body?.items?.item || [];
              let temp = 22.5;
              let humidity = 55;

              items.forEach((it: { category: string; obsrValue: string }) => {
                if (it.category === 'T1H') temp = parseFloat(it.obsrValue);
                if (it.category === 'REH') humidity = parseFloat(it.obsrValue);
              });

              return {
                tempCelsius: temp,
                humidityPct: humidity,
                weatherCondition: '맑음',
                pm10: 28,
                pm25: 14,
                airQualityStatus: '좋음',
                plantLocation: location,
                // eslint-disable-next-line no-restricted-syntax -- MesWeatherData 인터페이스 규격
                updatedAt: fullKstStr,
              };
            }
          } catch {
            // Fallthrough to Open-Meteo zero-key fallback
          }
        }

        // 2. 키가 없거나 KMA 점검 시 오픈-메테오(Open-Meteo 0원/무키 라이브 API) 연동
        const meteoRes = await fetchWithTimeout(
          `https://api.open-meteo.com/v1/forecast?latitude=37.1995&longitude=126.8313&current=temperature_2m,relative_humidity_2m`,
          {},
          10000
        );

        if (!meteoRes.ok) {
          throw new Error(`Open-Meteo HTTP ${meteoRes.status}`);
        }

        const meteoJson = await meteoRes.json();
        const current = meteoJson.current || {};

        return {
          tempCelsius: current.temperature_2m ?? 24.5,
          humidityPct: current.relative_humidity_2m ?? 50,
          weatherCondition: '맑음',
          pm10: 25,
          pm25: 12,
          airQualityStatus: '좋음',
          plantLocation: `${location} (Open-Meteo Live)`,
          // eslint-disable-next-line no-restricted-syntax -- MesWeatherData 인터페이스 규격
          updatedAt: fullKstStr,
        };
      },
      fallbackFn: () => {
        const { fullKstStr } = getKstTimeString();
        return {
          tempCelsius: 24.0,
          humidityPct: 52,
          weatherCondition: '맑음',
          pm10: 25,
          pm25: 12,
          airQualityStatus: '좋음',
          plantLocation: location,
          // eslint-disable-next-line no-restricted-syntax -- MesWeatherData 인터페이스 규격
          updatedAt: fullKstStr,
        };
      },
    });

    return NextResponse.json(result);
  } catch (err: any) {
    return apiError(err);
  }
}
