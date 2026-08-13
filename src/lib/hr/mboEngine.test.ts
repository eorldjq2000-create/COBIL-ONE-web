import { describe, it, expect } from 'vitest'
import { calculateMboGrades, MboEvaluationScore } from './mboEngine'

describe('mboEngine - calculateMboGrades', () => {
  it('가중합 계산이 정확한지 확인 (self: 100, manager: 100, executive: 100 -> 100점 S등급)', () => {
    const input: MboEvaluationScore[] = [
      {
        emp_id: 'emp1',
        emp_name: '홍길동',
        self_score: 100,
        manager_score: 100,
        executive_score: 100,
      },
    ]

    const result = calculateMboGrades(input)

    expect(result).toHaveLength(1)
    expect(result[0]).toEqual({
      emp_id: 'emp1',
      emp_name: '홍길동',
      weighted_total_score: 100,
      grade: 'S',
    })
  })

  it('가중합 30% + 40% + 30% 반영 연산이 올바른지 확인', () => {
    const input: MboEvaluationScore[] = [
      {
        emp_id: 'emp2',
        emp_name: '김철수',
        self_score: 90,     // 90 * 0.3 = 27
        manager_score: 80,  // 80 * 0.4 = 32
        executive_score: 70,// 70 * 0.3 = 21 -> total 80
      },
    ]

    const result = calculateMboGrades(input)

    expect(result[0].weighted_total_score).toBe(80)
    expect(result[0].grade).toBe('A')
  })

  it('등급 경계값(S: >=90, A: >=80, B: >=70, C: >=60, D: <60) 구분 확인', () => {
    const input: MboEvaluationScore[] = [
      { emp_id: 's', emp_name: 'S급', self_score: 90, manager_score: 90, executive_score: 90 }, // 90 -> S
      { emp_id: 'a', emp_name: 'A급', self_score: 89, manager_score: 90, executive_score: 90 }, // 89.7 -> Math.round -> 90 -> S
      { emp_id: 'a_exact', emp_name: 'A급정확', self_score: 80, manager_score: 80, executive_score: 80 }, // 80 -> A
      { emp_id: 'b_exact', emp_name: 'B급정확', self_score: 70, manager_score: 70, executive_score: 70 }, // 70 -> B
      { emp_id: 'c_exact', emp_name: 'C급정확', self_score: 60, manager_score: 60, executive_score: 60 }, // 60 -> C
      { emp_id: 'd_exact', emp_name: 'D급정확', self_score: 59, manager_score: 59, executive_score: 59 }, // 59 -> D
    ]

    const results = calculateMboGrades(input)

    expect(results.find(r => r.emp_id === 's')?.grade).toBe('S')
    expect(results.find(r => r.emp_id === 'a_exact')?.grade).toBe('A')
    expect(results.find(r => r.emp_id === 'b_exact')?.grade).toBe('B')
    expect(results.find(r => r.emp_id === 'c_exact')?.grade).toBe('C')
    expect(results.find(r => r.emp_id === 'd_exact')?.grade).toBe('D')
  })

  it('여러 직원을 배열로 넘겼을 때 각자 독립적으로 계산되는지 확인', () => {
    const input: MboEvaluationScore[] = [
      { emp_id: '1', emp_name: '직원1', self_score: 100, manager_score: 100, executive_score: 100 },
      { emp_id: '2', emp_name: '직원2', self_score: 50, manager_score: 50, executive_score: 50 },
    ]

    const results = calculateMboGrades(input)

    expect(results).toHaveLength(2)
    expect(results[0].grade).toBe('S')
    expect(results[1].grade).toBe('D')
  })

  it('빈 배열 입력 시 빈 배열 반환', () => {
    expect(calculateMboGrades([])).toEqual([])
  })
})
