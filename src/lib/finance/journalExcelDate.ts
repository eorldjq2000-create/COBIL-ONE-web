function toNum(v: unknown): number {
  if (v === undefined || v === null || v === '') return 0;
  const n = Number(String(v).replace(/,/g, '').trim());
  return isNaN(n) ? 0 : Math.round(n);
}

export function parseDate(rDate?: unknown, rMonth?: string, rDay?: string): { date?: string; error?: string } {
  if (rMonth && rDay && (rDate === undefined || rDate === null || rDate === '')) {
    const ds = `${new Date().getFullYear()}-${String(toNum(rMonth)).padStart(2, '0')}-${String(toNum(rDay)).padStart(2, '0')}`;
    return /^\d{4}-\d{2}-\d{2}$/.test(ds) ? { date: ds } : { error: '월/일 날짜 형식이 올바르지 않습니다.' };
  }
  if (rDate === undefined || rDate === null || rDate === '') return { error: '날짜가 누락되었습니다.' };

  // 1. 숫자인 경우: 엑셀 일련번호 (1900 체계, 25569 = 1970-01-01)
  if (typeof rDate === 'number') {
    const utcMs = (rDate - 25569) * 86400000;
    const dt = new Date(utcMs);
    if (isNaN(dt.getTime())) return { error: '날짜 형식이 올바르지 않습니다.' };
    const year = dt.getUTCFullYear();
    if (year < 2000 || year > 2100) {
      return { error: '날짜 연도가 유효 범위(2000~2100)를 벗어났습니다.' };
    }
    const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const day = String(dt.getUTCDate()).padStart(2, '0');
    return { date: `${year}-${month}-${day}` };
  }

  const s = String(rDate).trim();
  if (!s) return { error: '날짜가 누락되었습니다.' };

  let year: number | null = null;
  let candidateDate: string | null = null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    year = parseInt(s.slice(0, 4), 10);
    candidateDate = s;
  } else if (/^\d{4}[./]\d{1,2}[./]\d{1,2}$/.test(s)) {
    const p = s.split(/[./]/);
    year = parseInt(p[0], 10);
    candidateDate = `${p[0]}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')}`;
  } else if (/^\d{8}$/.test(s)) {
    year = parseInt(s.slice(0, 4), 10);
    candidateDate = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  } else {
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) {
      year = dt.getFullYear();
      candidateDate = `${year}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
  }

  if (year !== null && candidateDate !== null) {
    if (year < 2000 || year > 2100) {
      return { error: '날짜 연도가 유효 범위(2000~2100)를 벗어났습니다.' };
    }
    return { date: candidateDate };
  }

  return { error: '날짜 형식이 올바르지 않습니다.' };
}
