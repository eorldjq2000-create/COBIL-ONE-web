import { cachedKoreanHolidays, fetchKoreanHolidays } from '@/lib/holidays/koreanHolidays';
import { withReadRequest } from '@/server/db/withReadRequest';
import type { BeforeTxContext } from '@/server/http/types';
import { attendanceRange, type HolidayFetcher, type HolidayResult } from './attendanceInput';

// 공휴일 외부 조회는 근태 잠금 밖에서만 한다(PGR164). 잠금 안은 cachedLeaveHolidays 만 쓴다.

/** 잔여·판정이 asOf 에서 공휴일을 물을 수 있는 해(attendanceInput.ts attendanceRange 와 같은 범위) */
export function judgementYears(asOf: string): number[] {
  const from = Number(attendanceRange(asOf).from.slice(0, 4));
  const to = Number(asOf.slice(0, 4));
  const years: number[] = [];
  for (let y = from; y <= to; y += 1) years.push(y);
  return years;
}

/** 캐시만 읽는 fetcher — 없으면 실패 결과라 판정 flags 에 HOLIDAYS_UNAVAILABLE 이 선다 */
export const cachedLeaveHolidays: HolidayFetcher = (year) => cachedKoreanHolidays(year);

/** 잠금 밖에서 판정 해의 공휴일을 미리 묻는다. 실패는 삼키고(판정이 503 으로 막는다) 던지지 않는다 */
export async function warmLeaveHolidays(asOf: string, fetcher: HolidayFetcher = fetchKoreanHolidays): Promise<void> {
  await Promise.all(judgementYears(asOf).map((y) => fetcher(y).catch(() => undefined)));
}

/** 크론용: 해마다 한 번 물은 결과를 메모리에 들고 잠금 안에서는 그것만 돌려준다 */
export async function prefetchLeaveHolidays(asOf: string, fetcher: HolidayFetcher): Promise<HolidayFetcher> {
  const got = new Map<number, HolidayResult>();
  for (const y of judgementYears(asOf)) {
    got.set(y, await fetcher(y).catch((): HolidayResult => ({ success: false, holidays: [] })));
  }
  return async (y) => got.get(y) ?? { success: false, holidays: [] };
}

/** 범용 전이 beforeTx: 신청의 starts_on 을 읽기 트랜잭션으로 읽어 데운다. 안 보이면 그냥 둔다(본 트랜잭션이 404) */
export async function warmForLeaveRequest(c: BeforeTxContext, id: string): Promise<void> {
  const to = (c.input as { to?: string } | null)?.to;
  if (to !== 'SUBMITTED' && to !== 'APPROVED') return;
  const startsOn = await withReadRequest({ user_id: c.authUser.id, companyId: c.companyId, branchId: c.branchId ?? null },
    async (client) => (await client.query<{ s: string }>(
      `SELECT to_char(starts_on, 'YYYY-MM-DD') AS s FROM app.leave_request WHERE company_id = $1 AND id = $2`,
      [c.companyId, id])).rows[0]?.s);
  if (startsOn) await warmLeaveHolidays(startsOn);
}
