import type { FilingAgency, FilingKind } from './forms/types';

export interface ReservationIdParams {
  agency: FilingAgency | string;
  kind: FilingKind | string;
  period?: string | null;
  eventId?: string | null;
  uid?: string | null;
}

export function reservationId(params: ReservationIdParams): string {
  const { agency, kind, period, eventId, uid } = params;

  if (!agency || typeof agency !== 'string') {
    throw new Error('예약 키 생성을 위해 agency가 필요합니다.');
  }
  if (!kind || typeof kind !== 'string') {
    throw new Error('예약 키 생성을 위해 kind가 필요합니다.');
  }

  const isEventKind = kind === 'ACQ' || kind === 'LOSE';
  const targetKey = isEventKind ? eventId : uid;

  if (!targetKey || typeof targetKey !== 'string') {
    throw new Error(
      isEventKind
        ? '취득/상실 신고 예약 키 생성에는 eventId가 필요합니다.'
        : '신고 예약 키 생성에는 uid가 필요합니다.'
    );
  }

  const periodStr = period && typeof period === 'string' && period.trim() ? period.trim() : 'NA';

  const parts = [agency.trim(), kind.trim(), periodStr, targetKey.trim()];

  for (const part of parts) {
    if (part.includes('__')) {
      throw new Error(`구분자 '__'는 예약 키 구성 요소에 포함될 수 없습니다: ${part}`);
    }
  }

  return parts.join('__');
}
