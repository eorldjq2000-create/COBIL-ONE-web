export function formatWon(n: number | undefined | null): string {
  if (n === undefined || n === null || isNaN(n)) return '0 원';
  return `${new Intl.NumberFormat('ko-KR').format(n)} 원`;
}

export function formatKstDate(dateStr: string | undefined | null): string {
  if (!dateStr) return '-';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return dateStr;
  }
}

export function getRiskLevelBadge(level: number): { label: string; bg: string; text: string } {
  if (level >= 15) return { label: '고위험', bg: 'bg-red-100 dark:bg-red-950/40', text: 'text-red-700 dark:text-red-400' };
  if (level >= 8) return { label: '중위험', bg: 'bg-amber-100 dark:bg-amber-950/40', text: 'text-amber-700 dark:text-amber-400' };
  return { label: '저위험', bg: 'bg-emerald-100 dark:bg-emerald-950/40', text: 'text-emerald-700 dark:text-emerald-400' };
}

export function getCountermeasureBadge(status: string): { label: string; bg: string; text: string } {
  switch (status) {
    case 'COMPLETED':
      return { label: '완료', bg: 'bg-emerald-100 dark:bg-emerald-950/40', text: 'text-emerald-700 dark:text-emerald-400' };
    case 'IN_PROGRESS':
      return { label: '진행중', bg: 'bg-blue-100 dark:bg-blue-950/40', text: 'text-blue-700 dark:text-blue-400' };
    case 'PENDING':
    default:
      return { label: '미완료', bg: 'bg-amber-100 dark:bg-amber-950/40', text: 'text-amber-700 dark:text-amber-400' };
  }
}

export function getIncidentTypeBadge(type: string): { label: string; bg: string; text: string } {
  switch (type) {
    case 'FATAL':
      return { label: '중대재해', bg: 'bg-red-200 dark:bg-red-900', text: 'text-red-900 dark:text-red-200' };
    case 'SERIOUS':
      return { label: '중상사고', bg: 'bg-red-100 dark:bg-red-950/40', text: 'text-red-700 dark:text-red-400' };
    case 'MINOR':
      return { label: '경상사고', bg: 'bg-orange-100 dark:bg-orange-950/40', text: 'text-orange-700 dark:text-orange-400' };
    case 'NEAR_MISS':
    default:
      return { label: '아차사고', bg: 'bg-amber-100 dark:bg-amber-950/40', text: 'text-amber-700 dark:text-amber-400' };
  }
}
