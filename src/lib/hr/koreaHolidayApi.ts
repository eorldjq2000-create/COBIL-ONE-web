/**
 * Korea Astronomical & Public Holiday API Client SDK
 * Integrated with KASI (한국천문연구원_특일 정보 API) via data.go.kr
 */

export interface PublicHolidayItem {
  dateName: string;
  isHoliday: boolean;
  locdate: string; // YYYYMMDD
  formattedDate: string; // YYYY-MM-DD
}

export interface PublicHolidayResponse {
  success: boolean;
  solYear: string;
  solMonth?: string;
  totalCount: number;
  holidays: PublicHolidayItem[];
  error?: string;
}

/**
 * 연도/월별 공휴일 목록 조회
 * @param year 연도 (예: '2026')
 * @param month 월 (예: '08' 또는 undefined)
 */
export async function fetchPublicHolidays(year: string, month?: string): Promise<PublicHolidayResponse> {
  try {
    let url = `/api/external-apis/holidays?solYear=${year}`;
    if (month) {
      url += `&solMonth=${month}`;
    }

    const res = await fetch(url);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: '네트워크 오류' }));
      return { success: false, solYear: year, totalCount: 0, holidays: [], error: err.error };
    }

    return await res.json();
  } catch (error: any) {
    console.error('fetchPublicHolidays Error:', error);
    return { success: false, solYear: year, totalCount: 0, holidays: [], error: error.message || '공휴일 정보 조회 실패' };
  }
}

/**
 * 특정 날짜(YYYY-MM-DD)가 관보 정식 공포된 법정 공휴일/대체공휴일인지 판별
 */
export async function checkIfStatutoryHoliday(dateStr: string): Promise<{ isHoliday: boolean; holidayName?: string }> {
  const [year, month] = dateStr.split('-');
  const formattedTarget = dateStr.trim();

  const res = await fetchPublicHolidays(year, month);
  if (!res.success || !res.holidays) {
    return { isHoliday: false };
  }

  const found = res.holidays.find(h => h.formattedDate === formattedTarget && h.isHoliday);
  if (found) {
    return { isHoliday: true, holidayName: found.dateName };
  }

  return { isHoliday: false };
}
