import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export const revalidate = 86400; // 하루 (24시간) 캐싱

const SERVICE_KEY = process.env.DATA_GO_KR_HOLIDAY_KEY || process.env.NTS_API_KEY;
const HOLIDAY_BASE_URL = "https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService";

export async function GET(request: Request) {
  try {
    const serviceKey = process.env.DATA_GO_KR_HOLIDAY_KEY || process.env.NTS_API_KEY || SERVICE_KEY;
    if (!serviceKey) {
      return NextResponse.json(
        { error: '공휴일 API 키가 설정되지 않았습니다.' },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(request.url);
    const solYear = searchParams.get('solYear') || new Date().getFullYear().toString();
    const solMonth = searchParams.get('solMonth') ? searchParams.get('solMonth')!.padStart(2, '0') : undefined;

    // 한국천문연구원 특일 정보 API - 공휴일 정보 조회 (/getRestDeInfo)
    let url = `${HOLIDAY_BASE_URL}/getRestDeInfo?serviceKey=${serviceKey}&solYear=${solYear}&_type=json&numOfRows=100`;
    if (solMonth) {
      url += `&solMonth=${solMonth}`;
    }

    const response = await fetchWithTimeout(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    }, 10000);

    if (!response.ok) {
      const errText = await response.text();
      console.error('Korea Holiday API HTTP Error:', response.status, errText);
      return NextResponse.json({ error: `공휴일 API 오류 (${response.status})`, details: errText }, { status: response.status });
    }

    const rawData = await response.json();
    const items = rawData?.response?.body?.items?.item;

    let holidayList: any[] = [];
    if (Array.isArray(items)) {
      holidayList = items;
    } else if (items && typeof items === 'object') {
      holidayList = [items];
    }

    const holidays = holidayList.map((item: any) => ({
      dateName: item.dateName, // 공휴일 명칭 (예: 어린이날, 대체공휴일)
      isHoliday: item.isHoliday === 'Y',
      locdate: item.locdate.toString(), // YYYYMMDD
      formattedDate: `${item.locdate.toString().slice(0, 4)}-${item.locdate.toString().slice(4, 6)}-${item.locdate.toString().slice(6, 8)}`
    }));

    return NextResponse.json({
      success: true,
      solYear,
      solMonth,
      totalCount: holidays.length,
      holidays
    }, {
      headers: {
        'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    });

  } catch (error: any) {
    return apiError(error);
  }
}
