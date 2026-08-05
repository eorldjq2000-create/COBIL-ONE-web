import { NextRequest, NextResponse } from 'next/server';
import { executeResilientApiCall } from '@/lib/external-apis/apiProxy';

export interface HolidayItem {
  dateName: string;
  isHoliday: boolean;
  locdate: string; // YYYYMMDD
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const year = searchParams.get('year') || new Date().getFullYear().toString();
    const month = searchParams.get('month') || (new Date().getMonth() + 1).toString().padStart(2, '0');

    const result = await executeResilientApiCall<HolidayItem[]>({
      key: `kasi-holidays-${year}-${month}`,
      ttlMs: 1000 * 60 * 60 * 24 * 30, // 30일 캐싱
      fetchFn: async () => {
        const apiKey = process.env.DATA_GO_KR_API_KEY;
        if (!apiKey) {
          throw new Error('API Key for KASI Holidays is missing.');
        }

        const formattedMonth = month.padStart(2, '0');
        const res = await fetch(
          `http://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getHoliDeInfo?serviceKey=${encodeURIComponent(
            apiKey
          )}&solYear=${year}&solMonth=${formattedMonth}&_type=json`
        );

        if (!res.ok) {
          throw new Error(`KASI HTTP ${res.status}`);
        }

        const json = await res.json();
        const items = json?.response?.body?.items?.item;

        if (!items) {
          return [];
        }

        const itemList = Array.isArray(items) ? items : [items];
        return itemList.map((it: { dateName: string; isHoliday: string; locdate: number | string }) => ({
          dateName: it.dateName,
          isHoliday: it.isHoliday === 'Y',
          locdate: String(it.locdate),
        }));
      },
      fallbackFn: () => {
        // Known Statutory Holidays Fallback
        const fallbackHolidays: Record<string, HolidayItem[]> = {
          '01': [{ dateName: '신정', isHoliday: true, locdate: `${year}0101` }],
          '03': [{ dateName: '삼일절', isHoliday: true, locdate: `${year}0301` }],
          '05': [{ dateName: '어린이날', isHoliday: true, locdate: `${year}0505` }],
          '06': [{ dateName: '현충일', isHoliday: true, locdate: `${year}0606` }],
          '08': [{ dateName: '광복절', isHoliday: true, locdate: `${year}0815` }],
          '10': [
            { dateName: '개천절', isHoliday: true, locdate: `${year}1003` },
            { dateName: '한글날', isHoliday: true, locdate: `${year}1009` },
          ],
          '12': [{ dateName: '성탄절', isHoliday: true, locdate: `${year}1225` }],
        };
        const formattedMonth = month.padStart(2, '0');
        return fallbackHolidays[formattedMonth] || [];
      },
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : '서버 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
