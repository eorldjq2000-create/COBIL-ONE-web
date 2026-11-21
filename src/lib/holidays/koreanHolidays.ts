import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export interface KoreanHoliday {
  date: string;       // YYYY-MM-DD
  name: string;       // 공휴일 명칭 (예: 어린이날, 추석)
  isHoliday: boolean;
}

export interface FetchKoreanHolidaysResult {
  success: boolean;
  holidays: KoreanHoliday[];
  error?: string;
  statusCode?: number;
}

interface CacheEntry {
  timestamp: number;
  holidays: KoreanHoliday[];
}

const HOLIDAY_BASE_URL = 'https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12시간
const MAX_CACHE_SIZE = 20;

const holidayCache = new Map<string, CacheEntry>();

/**
 * 테스트용 캐시 초기화 함수
 */
export function clearHolidayCache(): void {
  holidayCache.clear();
}

/**
 * 테스트용 캐시 크기 확인 함수
 */
export function getHolidayCacheSize(): number {
  return holidayCache.size;
}

/** 캐시만 본다(네트워크 없음). 근태 잠금 안에서는 이것만 쓴다(PGR164) */
export async function cachedKoreanHolidays(year: string | number): Promise<FetchKoreanHolidaysResult> {
  const cached = holidayCache.get(String(year));
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) return { success: true, holidays: [...cached.holidays] };
  return { success: false, holidays: [], error: '공휴일 정보가 아직 준비되지 않았습니다.', statusCode: 503 };
}

/** 시험용: 해 하나를 캐시에 직접 넣는다 */
export function primeHolidayCache(year: string | number, holidays: KoreanHoliday[]): void {
  holidayCache.set(String(year), { timestamp: Date.now(), holidays: [...holidays] });
}

/**
 * 한국 공휴일 조회 함수 (data.go.kr 특일 정보 API)
 * 연도별 성공 결과만 12시간 메모리 캐시하며, 실패 결과는 캐시하지 않습니다.
 */
export async function fetchKoreanHolidays(year: string | number): Promise<FetchKoreanHolidaysResult> {
  const yearStr = String(year);
  const numYear = parseInt(yearStr, 10);

  // 연도 유효성 검증: ^\d{4}$ 이고 2000~2100 사이
  if (!/^\d{4}$/.test(yearStr) || isNaN(numYear) || numYear < 2000 || numYear > 2100) {
    return {
      success: false,
      holidays: [],
      error: '유효하지 않은 연도입니다. (2000~2100년 사이의 4자리 숫자여야 합니다.)',
      statusCode: 400,
    };
  }

  // 1. 메모리 캐시 확인 (12시간 유효)
  const cached = holidayCache.get(yearStr);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return {
      success: true,
      holidays: [...cached.holidays],
    };
  }

  // 2. 공휴일 API 키 검증
  const serviceKey = process.env.DATA_GO_KR_HOLIDAY_KEY || process.env.NTS_API_KEY;
  if (!serviceKey) {
    return {
      success: false,
      holidays: [],
      error: '공휴일 API 키가 설정되지 않았습니다.',
      statusCode: 503,
    };
  }

  // 3. data.go.kr API 호출 (최대 100건 조회)
  const url = `${HOLIDAY_BASE_URL}/getRestDeInfo?serviceKey=${serviceKey}&solYear=${yearStr}&_type=json&numOfRows=100`;

  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      },
      10000
    );

    if (!response.ok) {
      const errText = await response.text();
      console.error('Korea Holiday API HTTP Error:', response.status, errText);
      return {
        success: false,
        holidays: [],
        error: `공휴일 API 오류 (${response.status})`,
        statusCode: response.status,
      };
    }

    const rawData = await response.json();
    const resultCode = rawData?.response?.header?.resultCode;
    const resultMsg = rawData?.response?.header?.resultMsg;

    if (resultCode && resultCode !== '00') {
      console.error('Korea Holiday API resultCode error:', resultCode, resultMsg);
      return {
        success: false,
        holidays: [],
        error: `공휴일 API 오류 (${resultCode}: ${resultMsg || '오류'})`,
        statusCode: 502,
      };
    }

    const items = rawData?.response?.body?.items?.item;

    let holidayList: any[] = [];
    if (Array.isArray(items)) {
      holidayList = items;
    } else if (items && typeof items === 'object') {
      holidayList = [items];
    }

    const holidays: KoreanHoliday[] = holidayList.map((item: any) => {
      const locStr = String(item.locdate ?? '');
      const formattedDate = `${locStr.slice(0, 4)}-${locStr.slice(4, 6)}-${locStr.slice(6, 8)}`;
      return {
        date: formattedDate,
        name: String(item.dateName ?? ''),
        isHoliday: item.isHoliday === 'Y',
      };
    });

    // 성공 결과 중 공휴일이 1건 이상인 경우만 연도별 캐시에 저장 (0건인 경우는 캐시하지 않음)
    if (holidays.length > 0) {
      holidayCache.set(yearStr, {
        timestamp: Date.now(),
        holidays,
      });
      while (holidayCache.size > MAX_CACHE_SIZE) {
        const oldestKey = holidayCache.keys().next().value;
        if (oldestKey !== undefined) {
          holidayCache.delete(oldestKey);
        } else {
          break;
        }
      }
    }

    return {
      success: true,
      holidays,
    };
  } catch (error: any) {
    console.error('Korea Holiday API Exception:', error);
    return {
      success: false,
      holidays: [],
      error: error?.message || '공휴일 조회 중 오류가 발생했습니다.',
      statusCode: 500,
    };
  }
}
