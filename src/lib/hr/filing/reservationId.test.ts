import { describe, expect, it } from 'vitest';
import { reservationId } from './reservationId';

describe('reservationId', () => {
  it('취득(ACQ)과 상실(LOSE)은 eventId를 대상키로 사용하여 결정적 키를 생성한다', () => {
    const id1 = reservationId({
      agency: 'COMWEL',
      kind: 'ACQ',
      eventId: 'evt_acq_001',
    });
    expect(id1).toBe('COMWEL__ACQ__NA__evt_acq_001');

    const id2 = reservationId({
      agency: 'NPS',
      kind: 'LOSE',
      eventId: 'evt_lose_002',
    });
    expect(id2).toBe('NPS__LOSE__NA__evt_lose_002');
  });

  it('보수총액, 일용근로내용, 지급명세서는 uid와 period를 포함하여 키를 생성한다', () => {
    const idWage = reservationId({
      agency: 'COMWEL',
      kind: 'WAGE_TOTAL',
      period: '2026',
      uid: 'user_001',
    });
    expect(idWage).toBe('COMWEL__WAGE_TOTAL__2026__user_001');

    const idDaily = reservationId({
      agency: 'COMWEL',
      kind: 'DAILY_WORK',
      period: '2026-10',
      uid: 'user_002',
    });
    expect(idDaily).toBe('COMWEL__DAILY_WORK__2026-10__user_002');

    const idNts = reservationId({
      agency: 'NTS',
      kind: 'WITHHOLDING_STATEMENT',
      period: '2026',
      uid: 'user_003',
    });
    expect(idNts).toBe('NTS__WITHHOLDING_STATEMENT__2026__user_003');
  });

  it('구분자 "__"가 값에 포함되면 예외를 던진다', () => {
    expect(() =>
      reservationId({
        agency: 'COMWEL',
        kind: 'ACQ',
        eventId: 'evt__bad',
      })
    ).toThrow("구분자 '__'는 예약 키 구성 요소에 포함될 수 없습니다");

    expect(() =>
      reservationId({
        agency: 'COMWEL__EVIL',
        kind: 'ACQ',
        eventId: 'evt_1',
      })
    ).toThrow("구분자 '__'는 예약 키 구성 요소에 포함될 수 없습니다");
  });

  it('취득/상실에 eventId가 누락되면 예외를 던진다', () => {
    expect(() =>
      reservationId({
        agency: 'COMWEL',
        kind: 'ACQ',
        uid: 'user_1',
      })
    ).toThrow('취득/상실 신고 예약 키 생성에는 eventId가 필요합니다.');
  });

  it('보수총액 등에 uid가 누락되면 예외를 던진다', () => {
    expect(() =>
      reservationId({
        agency: 'COMWEL',
        kind: 'WAGE_TOTAL',
        period: '2026',
        eventId: 'evt_1',
      })
    ).toThrow('신고 예약 키 생성에는 uid가 필요합니다.');
  });
});
