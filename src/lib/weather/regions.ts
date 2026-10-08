export interface WeatherRegion {
  code: string;
  name: string;
  lat: number;
  lon: number;
}

export const DEFAULT_WEATHER_REGION = 'seoul';

export const KOREA_WEATHER_REGIONS: readonly WeatherRegion[] = [
  { code: 'seoul', name: '서울', lat: 37.5665, lon: 126.9780 },
  { code: 'busan', name: '부산', lat: 35.1796, lon: 129.0756 },
  { code: 'daegu', name: '대구', lat: 35.8714, lon: 128.6014 },
  { code: 'incheon', name: '인천', lat: 37.4563, lon: 126.7052 },
  { code: 'gwangju', name: '광주', lat: 35.1595, lon: 126.8526 },
  { code: 'daejeon', name: '대전', lat: 36.3504, lon: 127.3845 },
  { code: 'ulsan', name: '울산', lat: 35.5389, lon: 129.3114 },
  { code: 'sejong', name: '세종', lat: 36.4800, lon: 127.2890 },
  { code: 'gyeonggi', name: '경기(수원)', lat: 37.2636, lon: 127.0286 },
  { code: 'gangwon', name: '강원(춘천)', lat: 37.8813, lon: 127.7298 },
  { code: 'chungbuk', name: '충북(청주)', lat: 36.6424, lon: 127.4890 },
  { code: 'chungnam', name: '충남(홍성)', lat: 36.6015, lon: 126.6608 },
  { code: 'jeonbuk', name: '전북(전주)', lat: 35.8242, lon: 127.1480 },
  { code: 'jeonnam', name: '전남(무안)', lat: 34.8161, lon: 126.4629 },
  { code: 'gyeongbuk', name: '경북(안동)', lat: 36.5684, lon: 128.7294 },
  { code: 'gyeongnam', name: '경남(창원)', lat: 35.2280, lon: 128.6811 },
  { code: 'jeju', name: '제주', lat: 33.4996, lon: 126.5312 },
];

export function findWeatherRegion(code: string): WeatherRegion | undefined {
  if (!code) return undefined;
  return KOREA_WEATHER_REGIONS.find((r) => r.code === code);
}

export function findRegionByName(text: string): WeatherRegion | undefined {
  if (!text) return undefined;
  return KOREA_WEATHER_REGIONS.find((r) => {
    if (text.includes(r.name)) return true;
    const baseName = r.name.split('(')[0];
    if (baseName && text.includes(baseName)) return true;
    return false;
  });
}
