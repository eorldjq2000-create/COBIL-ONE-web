import { describe, it, expect } from 'vitest';
import { rankWeightOf, isRankAtLeast } from './rank';
import type { RankType } from '@/constants/rankWeight';

describe('rankWeightOf', () => {
  const rankTable: [RankType, number][] = [
    ['사원', 10],
    ['주임', 20],
    ['대리', 30],
    ['과장', 40],
    ['차장', 50],
    ['팀장', 60],
    ['부장', 70],
    ['지점장', 80],
    ['이사', 90],
    ['대표', 100],
  ];

  it.each(rankTable)('10개 직급 가중치: %s -> %i', (rank, expected) => {
    expect(rankWeightOf(rank)).toBe(expected);
  });

  const invalidTable: [unknown, string][] = [
    [null, 'null'],
    [undefined, 'undefined'],
    ['', '빈 문자열'],
    ['   ', '공백 문자열'],
    ['CEO', '미등록 직급명'],
    ['과장님', '접미사 직급명'],
    [99, '숫자 99'],
    [true, '불리언 true'],
    [{}, '객체'],
    [[], '배열'],
  ];

  it.each(invalidTable)('이상값(%s: %s)은 가중치 0을 반환한다', (input) => {
    expect(rankWeightOf(input)).toBe(0);
  });
});

describe('isRankAtLeast', () => {
  const boundaryTable: [unknown, RankType, boolean, string][] = [
    ['지점장', '이사', false, '지점장(80) < 이사(90)'],
    ['부장', '이사', false, '부장(70) < 이사(90)'],
    ['이사', '이사', true, '이사(90) >= 이사(90)'],
    ['대표', '이사', true, '대표(100) >= 이사(90)'],
    ['사원', '사원', true, '사원(10) >= 사원(10)'],
    ['대리', '과장', false, '대리(30) < 과장(40)'],
    ['차장', '팀장', false, '차장(50) < 팀장(60)'],
    ['팀장', '팀장', true, '팀장(60) >= 팀장(60)'],
  ];

  it.each(boundaryTable)('경계값 판정: %s vs %s -> %s (%s)', (rank, min, expected) => {
    expect(isRankAtLeast(rank, min)).toBe(expected);
  });

  const invalidRankTable: [unknown, string][] = [
    [null, 'null'],
    [undefined, 'undefined'],
    ['CEO', 'CEO'],
    [99, '99'],
    ['', '빈 문자열'],
  ];

  it.each(invalidRankTable)('이상값 %s (%s)에 대해서는 항상 false를 반환한다', (rank) => {
    expect(isRankAtLeast(rank, '사원')).toBe(false);
    expect(isRankAtLeast(rank, '이사')).toBe(false);
  });
});
