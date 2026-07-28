import { query, where, or, QueryConstraint, CollectionReference } from "firebase/firestore";

/**
 * 🚀 [Phase 11.0] 🗄️ 오프라인 캐시 과부하 방어용 투-트랙 하이브리드 필터
 *
 * 신입사원이나 앱 재설치 시 Firestore가 수년 치 과거 데이터를 전부 긁어오는 현상(읽기 요금 폭탄 & 브라우저 뻗음)을 방어합니다.
 * 단순히 "최근 3개월"로만 필터링하면 오래전에 작성된 "결재 대기 중(PENDING)" 문서를 캐시에서 놓쳐 오프라인 화면에서 보이지 않는 버그가 발생합니다.
 * 이를 해결하기 위해 상태(Status) 기반 조건과 날짜(Time-Window) 기반 조건을 or() 절로 묶는 글로벌 유틸리티입니다.
 *
 * @param collectionRef Firestore 컬렉션 참조 객체
 * @param monthsAgo 캐싱 허용 날짜 윈도우 (기본값: 3개월)
 * @returns 안전하게 필터링된 Firestore Query 객체
 */
export function buildHybridOfflineQuery(collectionRef: CollectionReference, monthsAgo: number = 3) {
  const dateLimit = new Date();
  dateLimit.setMonth(dateLimit.getMonth() - monthsAgo);

  // Firestore v9+ or() 절 활용 (상태가 진행 중이거나, 3개월 이내에 업데이트된 것들만 실시간 캐시)
  return query(
    collectionRef,
    or(
      where("status", "in", ["PENDING", "PROCESSING", "HOLD"]), // 기안 중, 처리 중인 중요 데이터
      where("updatedAt", ">=", dateLimit) // 최근 3개월 내에 변동된 활성 데이터
    )
  );
}
