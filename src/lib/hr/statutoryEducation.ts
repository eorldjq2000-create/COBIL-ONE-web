export interface StatutoryCourse {
  key: string;
  name: string;
  basis: string;
  cycle: string;
  mode: string;
}

/**
 * 상시 근로자 수에 따른 법정의무교육 대상 및 교육 방식 매핑 (2026 고용노동부 안내 기준)
 *
 * @param employeeCount 상시 근로자 수 (재직자 수)
 * @returns 법정의무교육 과정 목록
 */
export function getStatutoryCourses(employeeCount: number): StatutoryCourse[] {
  const count = Math.max(0, employeeCount || 0);

  const courses: StatutoryCourse[] = [
    {
      key: 'sexual_harassment',
      name: '직장 내 성희롱 예방교육',
      basis: '남녀고용평등법 제13조',
      cycle: '연 1회',
      mode: count < 10 ? '자료 게시·배포 가능' : '정식 교육',
    },
    {
      key: 'disability_awareness',
      name: '직장 내 장애인 인식개선교육',
      basis: '장애인고용촉진법',
      cycle: '연 1회 1시간 이상',
      mode: count < 50 ? '간이 교육 가능' : '정식 교육',
    },
    {
      key: 'occupational_safety',
      name: '산업안전보건교육',
      basis: '산업안전보건법',
      cycle: '매반기',
      mode:
        count >= 5
          ? '업종별 면제 여부 확인'
          : '원칙적 제외(고위험 업종은 확인)',
    },
    {
      key: 'privacy_protection',
      name: '개인정보보호교육',
      basis: '개인정보 보호법 제28조',
      cycle: '연 1회',
      mode: '개인정보취급자 대상',
    },
    {
      key: 'retirement_pension',
      name: '퇴직연금교육',
      basis: '근로자퇴직급여 보장법 제32조',
      cycle: '연 1회',
      mode: 'DB·DC형 도입 사업장',
    },
  ];

  // 직장 내 괴롭힘은 법정의무교육이 아니므로 일반 목록에선 제외하고,
  // 상시근로자 10인 이상 사업장일 때 취업규칙 작성·신고 의무 안내 항목으로 추가
  if (count >= 10) {
    courses.push({
      key: 'workplace_bullying',
      name: '직장 내 괴롭힘 예방',
      basis: '근로기준법 제93조',
      cycle: '-',
      mode: '취업규칙 기재 의무(교육 아님)',
    });
  }

  return courses;
}
