export function leaveStatusLabel(t: (k: string) => string, status: string): string {
  switch (status) {
    case 'SUBMITTED':
      return t('제출');
    case 'APPROVED':
      return t('승인');
    case 'REJECTED':
      return t('반려');
    case 'WITHDRAWN':
      return t('철회');
    case 'CANCELLED':
      return t('승인 취소');
    case 'DRAFT':
      return t('초안');
    default:
      return status;
  }
}

export function adminLeaveStatusLabel(t: (k: string) => string, status: string): string {
  if (status === 'CANCELLED') return t('철회');
  return leaveStatusLabel(t, status);
}

function parseUtcDateMs(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function weekdayCount(start: string, end: string): number {
  const startMs = parseUtcDateMs(start);
  const endMs = parseUtcDateMs(end);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return 0;
  let count = 0;
  for (let ms = startMs; ms <= endMs; ms += 86400000) {
    const day = new Date(ms).getUTCDay();
    if (day >= 1 && day <= 5) count += 1;
  }
  return count;
}

export function suggestedHours(start: string, end: string): number {
  return weekdayCount(start, end) * 8;
}
