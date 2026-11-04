const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseDateMs(input: number | string | Date): number {
  if (typeof input === 'number') return input;
  if (input instanceof Date) return input.getTime();
  const parsed = new Date(input).getTime();
  return isNaN(parsed) ? 0 : parsed;
}

export function isRecurrenceTicket(
  currentCreatedAt: number | string | Date,
  previousCreatedAt: number | string | Date,
  windowDays = 90
): boolean {
  const currentMs = parseDateMs(currentCreatedAt);
  const prevMs = parseDateMs(previousCreatedAt);

  if (currentMs <= 0 || prevMs <= 0) {
    return false;
  }

  const diffMs = currentMs - prevMs;
  if (diffMs < 0) {
    return false;
  }

  const windowMs = windowDays * MS_PER_DAY;
  return diffMs <= windowMs;
}
