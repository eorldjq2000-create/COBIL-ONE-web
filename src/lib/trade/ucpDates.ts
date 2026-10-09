/**
 * UCP 600 Date Calculations
 * Pure functions: deterministic KST/UTC date string arithmetic.
 */

export function parseYmd(dateStr: unknown): { y: number; m: number; d: number } | null {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const parts = dateStr.split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const maxD = m === 2 ? (isLeap ? 29 : 28) : (m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31);
  if (d > maxD) return null;
  return { y, m, d };
}

function formatYmd(y: number, m: number, d: number): string {
  const mm = m < 10 ? `0${m}` : `${m}`;
  const dd = d < 10 ? `0${d}` : `${d}`;
  return `${y}-${mm}-${dd}`;
}

function getUtcdow(y: number, m: number, d: number): number {
  const ms = Date.UTC(y, m - 1, d);
  const days = Math.floor(ms / 86400000);
  let dow = (days + 4) % 7;
  if (dow < 0) dow += 7;
  return dow; // 0=Sun, 6=Sat
}

function addDaysToYmd(y: number, m: number, d: number, n: number): string {
  const ms = Date.UTC(y, m - 1, d) + n * 86400000;
  const nextDate = new Date(ms);
  return formatYmd(nextDate.getUTCFullYear(), nextDate.getUTCMonth() + 1, nextDate.getUTCDate());
}

export function isBankBusinessDay(dateStr: string, holidays: string[] = []): boolean {
  const parsed = parseYmd(dateStr);
  if (!parsed) return false;
  const dow = getUtcdow(parsed.y, parsed.m, parsed.d);
  if (dow === 0 || dow === 6) return false;
  if (Array.isArray(holidays) && holidays.includes(dateStr)) return false;
  return true;
}

export function addCalendarDays(dateStr: string, n: number): string | null {
  const parsed = parseYmd(dateStr);
  if (!parsed || !Number.isInteger(n)) return null;
  return addDaysToYmd(parsed.y, parsed.m, parsed.d, n);
}

export function nextBusinessDayOnOrAfter(dateStr: string, holidays: string[] = []): string | null {
  const parsed = parseYmd(dateStr);
  if (!parsed) return null;
  let curr = dateStr;
  for (let i = 0; i < 30; i++) {
    if (isBankBusinessDay(curr, holidays)) {
      return curr;
    }
    const next = addCalendarDays(curr, 1);
    if (!next) return null;
    curr = next;
  }
  return curr;
}

export function bankingDaysElapsed(
  presentationDate: string,
  todayKst: string,
  holidays: string[] = []
): { elapsed: number; isExamPeriodOver: boolean } | null {
  const pParsed = parseYmd(presentationDate);
  const tParsed = parseYmd(todayKst);
  if (!pParsed || !tParsed) return null;

  let elapsed = 0;
  let curr = addCalendarDays(presentationDate, 1);
  if (!curr) return null;

  while (curr <= todayKst) {
    if (isBankBusinessDay(curr, holidays)) {
      elapsed++;
    }
    const next = addCalendarDays(curr, 1);
    if (!next) return null;
    curr = next;
  }

  return {
    elapsed,
    isExamPeriodOver: elapsed > 5,
  };
}

export function presentationDeadline(
  onBoardDate: string,
  presentationDays: number = 21,
  holidays: string[] = []
): string | null {
  const rawDeadline = addCalendarDays(onBoardDate, presentationDays);
  if (!rawDeadline) return null;
  return nextBusinessDayOnOrAfter(rawDeadline, holidays);
}

export function isStale(
  onBoardDate: string,
  presentationDays: number = 21,
  todayKst: string = '',
  holidays: string[] = []
): { isStale: boolean; remainingDays: number; deadline: string } | null {
  const deadline = presentationDeadline(onBoardDate, presentationDays, holidays);
  if (!deadline) return null;
  const tParsed = parseYmd(todayKst);
  if (!tParsed) return null;
  const dParsed = parseYmd(deadline);
  if (!dParsed) return null;

  const todayMs = Date.UTC(tParsed.y, tParsed.m - 1, tParsed.d);
  const deadlineMs = Date.UTC(dParsed.y, dParsed.m - 1, dParsed.d);

  const diffDays = Math.floor((deadlineMs - todayMs) / 86400000);
  const remainingDays = Math.max(0, diffDays);
  const stale = todayKst > deadline;

  return {
    isStale: stale,
    remainingDays,
    deadline,
  };
}
