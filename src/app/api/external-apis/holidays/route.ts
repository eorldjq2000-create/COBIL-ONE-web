import { NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { fetchKoreanHolidays } from '@/lib/holidays/koreanHolidays';
import { checkRateLimit } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/http/clientIp';

export const revalidate = 86400; // 하루 (24시간) 캐싱

export async function GET(request: Request) {
  try {
    const rateLimit = await checkRateLimit(`pub_holidays_${getClientIp(request)}`, 60, 60);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    const { searchParams } = new URL(request.url);
    const solYear = searchParams.get('solYear') || new Date().getFullYear().toString();
    const rawMonth = searchParams.get('solMonth');

    let solMonth: string | undefined = undefined;
    if (rawMonth !== null && rawMonth !== undefined) {
      if (!/^(0?[1-9]|1[0-2])$/.test(rawMonth)) {
        return NextResponse.json(
          { error: 'solMonth는 1~12 사이의 숫자여야 합니다.' },
          { status: 400 }
        );
      }
      solMonth = rawMonth.padStart(2, '0');
    }

    const result = await fetchKoreanHolidays(solYear);

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || '공휴일 API 오류가 발생했습니다.' },
        { status: result.statusCode || 503 }
      );
    }

    let holidayList = result.holidays;
    if (solMonth) {
      holidayList = holidayList.filter((h) => h.date.slice(5, 7) === solMonth);
    }

    const holidays = holidayList.map((item) => ({
      dateName: item.name,
      isHoliday: item.isHoliday,
      locdate: item.date.replace(/-/g, ''),
      formattedDate: item.date,
    }));

    return NextResponse.json(
      {
        success: true,
        solYear,
        solMonth,
        totalCount: holidays.length,
        holidays,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
        },
      }
    );
  } catch (error: any) {
    return apiError(error);
  }
}
