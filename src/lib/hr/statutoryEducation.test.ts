import { describe, expect, it } from 'vitest';
import { getStatutoryCourses } from './statutoryEducation';

describe('statutoryEducation - getStatutoryCourses', () => {
  it('handles 0 employees boundary', () => {
    const courses = getStatutoryCourses(0);
    const sexual = courses.find((c) => c.key === 'sexual_harassment');
    const disability = courses.find((c) => c.key === 'disability_awareness');
    const safety = courses.find((c) => c.key === 'occupational_safety');
    const bullying = courses.find((c) => c.key === 'workplace_bullying');

    expect(sexual?.mode).toBe('자료 게시·배포 가능');
    expect(disability?.mode).toBe('간이 교육 가능');
    expect(safety?.mode).toBe('원칙적 제외(고위험 업종은 확인)');
    expect(bullying).toBeUndefined();
    expect(courses).toHaveLength(5);
  });

  it('handles 4 employees boundary (less than 5)', () => {
    const courses = getStatutoryCourses(4);
    const sexual = courses.find((c) => c.key === 'sexual_harassment');
    const disability = courses.find((c) => c.key === 'disability_awareness');
    const safety = courses.find((c) => c.key === 'occupational_safety');
    const bullying = courses.find((c) => c.key === 'workplace_bullying');

    expect(sexual?.mode).toBe('자료 게시·배포 가능');
    expect(disability?.mode).toBe('간이 교육 가능');
    expect(safety?.mode).toBe('원칙적 제외(고위험 업종은 확인)');
    expect(bullying).toBeUndefined();
    expect(courses).toHaveLength(5);
  });

  it('handles 9 employees boundary (5 <= count < 10)', () => {
    const courses = getStatutoryCourses(9);
    const sexual = courses.find((c) => c.key === 'sexual_harassment');
    const disability = courses.find((c) => c.key === 'disability_awareness');
    const safety = courses.find((c) => c.key === 'occupational_safety');
    const bullying = courses.find((c) => c.key === 'workplace_bullying');

    expect(sexual?.mode).toBe('자료 게시·배포 가능');
    expect(disability?.mode).toBe('간이 교육 가능');
    expect(safety?.mode).toBe('업종별 면제 여부 확인');
    expect(bullying).toBeUndefined();
    expect(courses).toHaveLength(5);
  });

  it('handles 10 employees boundary (count >= 10)', () => {
    const courses = getStatutoryCourses(10);
    const sexual = courses.find((c) => c.key === 'sexual_harassment');
    const disability = courses.find((c) => c.key === 'disability_awareness');
    const safety = courses.find((c) => c.key === 'occupational_safety');
    const bullying = courses.find((c) => c.key === 'workplace_bullying');

    expect(sexual?.mode).toBe('정식 교육');
    expect(disability?.mode).toBe('간이 교육 가능');
    expect(safety?.mode).toBe('업종별 면제 여부 확인');
    expect(bullying).toBeDefined();
    expect(bullying?.mode).toBe('취업규칙 기재 의무(교육 아님)');
    expect(courses).toHaveLength(6);
  });

  it('handles 49 employees boundary (10 <= count < 50)', () => {
    const courses = getStatutoryCourses(49);
    const sexual = courses.find((c) => c.key === 'sexual_harassment');
    const disability = courses.find((c) => c.key === 'disability_awareness');
    const safety = courses.find((c) => c.key === 'occupational_safety');
    const bullying = courses.find((c) => c.key === 'workplace_bullying');

    expect(sexual?.mode).toBe('정식 교육');
    expect(disability?.mode).toBe('간이 교육 가능');
    expect(safety?.mode).toBe('업종별 면제 여부 확인');
    expect(bullying?.mode).toBe('취업규칙 기재 의무(교육 아님)');
    expect(courses).toHaveLength(6);
  });

  it('handles 50 employees boundary (count >= 50)', () => {
    const courses = getStatutoryCourses(50);
    const sexual = courses.find((c) => c.key === 'sexual_harassment');
    const disability = courses.find((c) => c.key === 'disability_awareness');
    const safety = courses.find((c) => c.key === 'occupational_safety');
    const bullying = courses.find((c) => c.key === 'workplace_bullying');

    expect(sexual?.mode).toBe('정식 교육');
    expect(disability?.mode).toBe('정식 교육');
    expect(safety?.mode).toBe('업종별 면제 여부 확인');
    expect(bullying?.mode).toBe('취업규칙 기재 의무(교육 아님)');
    expect(courses).toHaveLength(6);
  });

  it('always includes privacy and retirement pension courses', () => {
    const courses = getStatutoryCourses(25);
    const privacy = courses.find((c) => c.key === 'privacy_protection');
    const retirement = courses.find((c) => c.key === 'retirement_pension');

    expect(privacy).toBeDefined();
    expect(privacy?.basis).toBe('개인정보 보호법 제28조');
    expect(privacy?.mode).toBe('개인정보취급자 대상');

    expect(retirement).toBeDefined();
    expect(retirement?.basis).toBe('근로자퇴직급여 보장법 제32조');
    expect(retirement?.mode).toBe('DB·DC형 도입 사업장');
  });
});
