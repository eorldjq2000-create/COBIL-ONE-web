export interface SearchItem {
  title: string;
  description: string;
  url: string;
  category: string;
}

export const SEARCH_ITEMS: SearchItem[] = [
  { title: "대시보드", description: "매출 요약, 가입자 통계 및 긴급 점검 설정", url: "/", category: "이동" },
  { title: "매출 통계 차트", description: "주/월/년 통계 매출액 시각화 및 차트 분석", url: "/sales", category: "이동" },
  { title: "고객사 관리", description: "고객 회사 목록, 인원 한도 제어 및 플랜 상태 수정", url: "/companies", category: "이동" },
  { title: "사용자 관리", description: "전체 사용자 조회, 직급 및 권한 설정 관리", url: "/users", category: "이동" },
  { title: "시스템 공지", description: "전체 공지사항 작성 및 관리", url: "/system-notices", category: "이동" },
  { title: "시스템/API 관리", description: "API 토큰 및 시스템 구성 관리", url: "/system-api", category: "이동" },
  { title: "설정", description: "개인 프로필 설정 및 비밀번호 변경", url: "/settings", category: "이동" }
];
