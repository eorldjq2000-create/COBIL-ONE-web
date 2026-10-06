export const PURGE_GRACE_DAYS = 90;

/** 회사 하위 컬렉션 중 파기에서 제외(법정 보존): 대금결제 기록 5년(전자상거래법 시행령 제6조). */
export const RETAINED_COMPANY_SUBCOLLECTIONS = ['processedPayments'] as const;

/** 파기 후 회사 문서에 남길 필드(거래 주체 식별 — 시행령 제6조제2항제3호 범위). 그 밖의 필드는 모두 제거. */
export const COMPANY_TOMBSTONE_FIELDS = ['company_code', 'company_name', 'business_number', 'email'] as const;

/** 탈퇴 사용자 파기 후 남길 필드. */
export const USER_TOMBSTONE_FIELDS = ['uid', 'company_code', 'status', 'withdrawn_at'] as const;

/**
 * 기준 시점(now)으로부터 유예 90일 후 시각을 계산합니다.
 */
export function purgeAfterFrom(now: Date): Date {
  return new Date(now.getTime() + PURGE_GRACE_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Firestore Timestamp, Date 인스턴스, 숫자(ms 또는 초), ISO 문자열을 안전하게 파싱하여
 * 기준 시점(now) 기준 파기 대상(기한 도래) 여부를 판정합니다. 잘못된 값이면 false.
 */
export function isDue(purgeAfter: unknown, now: Date): boolean {
  if (purgeAfter === null || purgeAfter === undefined) {
    return false;
  }

  let target: Date | null = null;

  if (purgeAfter instanceof Date) {
    target = purgeAfter;
  } else if (typeof (purgeAfter as { toDate?: unknown }).toDate === 'function') {
    try {
      target = (purgeAfter as { toDate: () => Date }).toDate();
    } catch {
      return false;
    }
  } else if (
    typeof purgeAfter === 'object' &&
    purgeAfter !== null &&
    'seconds' in purgeAfter &&
    typeof (purgeAfter as { seconds: unknown }).seconds === 'number'
  ) {
    target = new Date((purgeAfter as { seconds: number }).seconds * 1000);
  } else if (typeof purgeAfter === 'string' || typeof purgeAfter === 'number') {
    target = new Date(purgeAfter);
  }

  if (!target || isNaN(target.getTime())) {
    return false;
  }

  return target.getTime() <= now.getTime();
}

/**
 * 회사 하위 컬렉션 이름 목록 중 법정 보존 대상(processedPayments)을 제외하고
 * 파기할 하위 컬렉션 이름 목록을 반환합니다.
 */
export function subcollectionsToDelete(names: string[]): string[] {
  const retainedSet = new Set<string>(RETAINED_COMPANY_SUBCOLLECTIONS);
  return names.filter((name) => !retainedSet.has(name));
}

/**
 * 원본 문서 객체에서 keep 배열에 지정된 키만 남기고 복사합니다. 없는 키는 생략합니다.
 */
export function tombstone<T extends readonly string[]>(
  data: Record<string, unknown>,
  keep: T
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of keep) {
    if (key in data && data[key] !== undefined) {
      result[key] = data[key];
    }
  }
  return result;
}
