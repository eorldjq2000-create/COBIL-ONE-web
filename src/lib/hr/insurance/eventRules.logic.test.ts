import { describe, it, expect } from 'vitest';
import {
  isValidDateString,
  addOneDayUtc,
  isRestrictedWorkType,
  buildAcquireEvent,
  buildLoseEvent,
} from './eventRules.logic';

describe('eventRules.logic - 날짜 유효성 검사 (isValidDateString)', () => {
  it('정상적인 날짜는 true를 반환한다', () => {
    expect(isValidDateString('2026-01-01')).toBe(true);
    expect(isValidDateString('2026-02-28')).toBe(true);
    expect(isValidDateString('2024-02-29')).toBe(true); // 윤년
  });

  it('변형 및 비정상 입력(2026-02-30, 2026-13-01, 빈 문자열, 20260101, 공백)은 false를 반환한다', () => {
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('2026-13-01')).toBe(false);
    expect(isValidDateString('')).toBe(false);
    expect(isValidDateString('20260101')).toBe(false);
    expect(isValidDateString(' 2026-01-01')).toBe(false);
    expect(isValidDateString('2026-01-01 ')).toBe(false);
    expect(isValidDateString('2026-02-29')).toBe(false); // 평년 2월 29일 없음
    expect(isValidDateString(null as unknown as string)).toBe(false);
    expect(isValidDateString(undefined as unknown as string)).toBe(false);
  });
});

describe('eventRules.logic - KST 날짜 1일 가산 (addOneDayUtc)', () => {
  it('월 말일 및 연말 날짜가 올바르게 다음 날로 전이된다', () => {
    expect(addOneDayUtc('2026-01-31')).toBe('2026-02-01');
    expect(addOneDayUtc('2026-04-30')).toBe('2026-05-01');
    expect(addOneDayUtc('2026-12-31')).toBe('2027-01-01');
  });

  it('윤년 2/28은 2/29로, 평년 2/28은 3/1로 전이된다', () => {
    expect(addOneDayUtc('2024-02-28')).toBe('2024-02-29'); // 윤년
    expect(addOneDayUtc('2024-02-29')).toBe('2024-03-01');
    expect(addOneDayUtc('2026-02-28')).toBe('2026-03-01'); // 평년
  });

  it('유효하지 않은 날짜는 null을 반환한다', () => {
    expect(addOneDayUtc('2026-02-30')).toBeNull();
    expect(addOneDayUtc('invalid')).toBeNull();
  });
});

describe('eventRules.logic - 자격취득 이벤트 생성 (buildAcquireEvent)', () => {
  it('정상 입력 시 취득 이벤트를 올바르게 생성한다', () => {
    const event = buildAcquireEvent({
      uid: 'user-01',
      name: '홍길동',
      joinDate: '2026-03-01',
      workType: '정규직',
      source: 'APPROVE_STAFF',
      branch_uid: 'br-hq',
    });

    expect(event).not.toBeNull();
    expect(event?.id).toBe('ACQUIRE_user-01_2026-03-01');
    expect(event?.type).toBe('ACQUIRE');
    expect(event?.event_date).toBe('2026-03-01');
    expect(event?.filing_state).toBe('DRAFT');
    expect(event?.layoutVerified).toBe(false);
    expect(event?.branch_uid).toBe('br-hq');
  });

  it('제외 근무형태(퇴직자, 프리랜서, 알바, undefined)는 null을 반환한다', () => {
    expect(isRestrictedWorkType('퇴직자')).toBe(true);
    expect(isRestrictedWorkType('프리랜서')).toBe(true);
    expect(isRestrictedWorkType('알바')).toBe(true);
    expect(isRestrictedWorkType(undefined)).toBe(true);

    const base = {
      uid: 'user-02',
      name: '김철수',
      joinDate: '2026-03-01',
      source: 'REGISTER_STAFF' as const,
    };

    expect(buildAcquireEvent({ ...base, workType: '퇴직자' })).toBeNull();
    expect(buildAcquireEvent({ ...base, workType: '프리랜서' })).toBeNull();
    expect(buildAcquireEvent({ ...base, workType: '알바' })).toBeNull();
    expect(buildAcquireEvent({ ...base, workType: undefined })).toBeNull();
    expect(buildAcquireEvent({ ...base, workType: null })).toBeNull();
    expect(buildAcquireEvent({ ...base, workType: '' })).toBeNull();
  });

  it('유효하지 않은 입사일은 null을 반환한다', () => {
    const event = buildAcquireEvent({
      uid: 'user-03',
      name: '이영희',
      joinDate: '2026-02-30',
      workType: '정규직',
      source: 'REGISTER_STAFF',
    });
    expect(event).toBeNull();
  });
});

describe('eventRules.logic - 자격상실 이벤트 생성 (buildLoseEvent)', () => {
  it('퇴사일 기준 익일(퇴사일+1)을 상실일로 계산하여 이벤트를 생성한다', () => {
    const event = buildLoseEvent({
      uid: 'user-04',
      name: '박민수',
      leaveDate: '2026-01-31',
      source: 'LEAVE_COMPANY',
    });

    expect(event).not.toBeNull();
    expect(event?.id).toBe('LOSE_user-04_2026-02-01');
    expect(event?.event_date).toBe('2026-02-01');
    expect(event?.type).toBe('LOSE');
    expect(event?.filing_state).toBe('DRAFT');
  });

  it('윤년 2/28 퇴사 시 상실일이 2/29가 된다', () => {
    const event = buildLoseEvent({
      uid: 'user-05',
      name: '최윤년',
      leaveDate: '2024-02-28',
      source: 'LEAVE_COMPANY',
    });

    expect(event?.event_date).toBe('2024-02-29');
    expect(event?.id).toBe('LOSE_user-05_2024-02-29');
  });

  it('명시적 eventDate가 제공되면 이를 검증 후 채택한다', () => {
    const event = buildLoseEvent({
      uid: 'user-06',
      name: '강명시',
      eventDate: '2026-05-10',
      source: 'MANUAL',
    });

    expect(event?.event_date).toBe('2026-05-10');
    expect(event?.id).toBe('LOSE_user-06_2026-05-10');
  });

  it('유효하지 않은 날짜는 null을 반환한다', () => {
    expect(
      buildLoseEvent({
        uid: 'user-07',
        name: '오류날짜',
        leaveDate: '2026-13-01',
        source: 'LEAVE_COMPANY',
      })
    ).toBeNull();
  });
});
