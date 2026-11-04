import { describe, it, expect } from 'vitest';
import {
  calculateDaysDifference,
  checkProjectDeadlines,
} from './projectDeadline';

describe('projectDeadline 기한 계산 순수 함수', () => {
  it('동일 날짜는 D-0(0일) 차이 반환', () => {
    expect(calculateDaysDifference('2026-11-04', '2026-11-04')).toBe(0);
  });

  it('미래 날짜는 양수 일수 반환 (D-10)', () => {
    expect(calculateDaysDifference('2026-11-14', '2026-11-04')).toBe(10);
  });

  it('과거 날짜는 음수 일수 반환 (지연 3일 = -3)', () => {
    expect(calculateDaysDifference('2026-11-01', '2026-11-04')).toBe(-3);
  });

  it('기한 40일 남았을 때 alert_level NONE', () => {
    const res = checkProjectDeadlines({
      end: '2026-12-14',
      status: 'IN_PROGRESS',
      baseDate: '2026-11-04',
      milestones: [],
    });
    expect(res.is_overdue).toBe(false);
    expect(res.days_remaining).toBe(40);
    expect(res.alert_level).toBe('NONE');
  });

  it('기한 20일 남았을 때 alert_level UPCOMING', () => {
    const res = checkProjectDeadlines({
      end: '2026-11-24',
      status: 'IN_PROGRESS',
      baseDate: '2026-11-04',
    });
    expect(res.alert_level).toBe('UPCOMING');
  });

  it('기한 5일 남았을 때 alert_level URGENT', () => {
    const res = checkProjectDeadlines({
      end: '2026-11-09',
      status: 'IN_PROGRESS',
      baseDate: '2026-11-04',
    });
    expect(res.alert_level).toBe('URGENT');
  });

  it('프로젝트 종료일이 지났으면 alert_level OVERDUE 및 is_overdue true', () => {
    const res = checkProjectDeadlines({
      end: '2026-11-01',
      status: 'IN_PROGRESS',
      baseDate: '2026-11-04',
    });
    expect(res.is_overdue).toBe(true);
    expect(res.alert_level).toBe('OVERDUE');
  });

  it('프로젝트 종료일은 남아도 미완료 마일스톤이 지연되었으면 OVERDUE 감지', () => {
    const res = checkProjectDeadlines({
      end: '2026-12-31',
      status: 'IN_PROGRESS',
      baseDate: '2026-11-04',
      milestones: [
        { id: 'm1', name: '요구정의', target_date: '2026-10-30', completed: false },
        { id: 'm2', name: '설계', target_date: '2026-11-10', completed: false },
      ],
    });
    expect(res.overdue_milestones_count).toBe(1);
    expect(res.upcoming_milestones_count).toBe(1);
    expect(res.alert_level).toBe('OVERDUE');
  });

  it('완료된(COMPLETED) 프로젝트는 기한이 지났어도 alert_level NONE 및 is_overdue false', () => {
    const res = checkProjectDeadlines({
      end: '2026-10-01',
      status: 'COMPLETED',
      baseDate: '2026-11-04',
    });
    expect(res.is_overdue).toBe(false);
    expect(res.alert_level).toBe('NONE');
  });
});
