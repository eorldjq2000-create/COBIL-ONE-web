const kstShortDtf = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const kstFullDtf = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatWon(amount: number): string {
  const formatted = new Intl.NumberFormat('ko-KR').format(amount || 0);
  return `${formatted}원`;
}

export function formatKstShort(dateIso?: string | null): string {
  if (!dateIso) return '-';
  try {
    const d = new Date(dateIso);
    if (Number.isNaN(d.getTime())) return '-';
    return kstShortDtf.format(d);
  } catch {
    return '-';
  }
}

export function formatKstFull(dateIso?: string | null): string {
  if (!dateIso) return '-';
  try {
    const d = new Date(dateIso);
    if (Number.isNaN(d.getTime())) return '-';
    return kstFullDtf.format(d);
  } catch {
    return '-';
  }
}
