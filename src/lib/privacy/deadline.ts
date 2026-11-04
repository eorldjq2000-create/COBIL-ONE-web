const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function toKstDateParts(dateInput: Date | string): {
  year: number;
  month: number;
  day: number;
} {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const kstTime = new Date(d.getTime() + KST_OFFSET_MS);
  return {
    year: kstTime.getUTCFullYear(),
    month: kstTime.getUTCMonth(),
    day: kstTime.getUTCDate(),
  };
}

export function calculateDueAtKST(receivedAt: Date | string): Date {
  const { year, month, day } = toKstDateParts(receivedAt);
  // Add 10 KST calendar days; deadline is end of that 10th day (23:59:59.999 KST)
  const targetKstDate = new Date(Date.UTC(year, month, day + 10, 23, 59, 59, 999));
  // Convert KST wall clock back to UTC
  return new Date(targetKstDate.getTime() - KST_OFFSET_MS);
}

export function calculateDueAtIsoKST(receivedAt: Date | string): string {
  return calculateDueAtKST(receivedAt).toISOString();
}

export function getRemainingDaysKST(
  dueAt: Date | string,
  nowInput?: Date | string
): number {
  const now = nowInput ? (typeof nowInput === 'string' ? new Date(nowInput) : nowInput) : new Date();
  const due = typeof dueAt === 'string' ? new Date(dueAt) : dueAt;

  const nowParts = toKstDateParts(now);
  const dueParts = toKstDateParts(due);

  const nowMidnight = Date.UTC(nowParts.year, nowParts.month, nowParts.day);
  const dueMidnight = Date.UTC(dueParts.year, dueParts.month, dueParts.day);

  const diffMs = dueMidnight - nowMidnight;
  return Math.round(diffMs / (24 * 60 * 60 * 1000));
}
