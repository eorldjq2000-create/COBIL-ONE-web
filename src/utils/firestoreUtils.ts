import { onSnapshot, DocumentReference, Query, DocumentSnapshot, QuerySnapshot } from "firebase/firestore";

/**
 * onSnapshot 실시간 구독 시 2번째 에러 콜백 인자 누락을 방지하고
 * console.warn 경고를 자동 주입하여 무한 재시도 및 무한 에러 루프를 차단하는 안전 래퍼 함수입니다.
 */
export function safeOnSnapshot<T>(
  docRef: DocumentReference<T>,
  onNext: (snapshot: DocumentSnapshot<T>) => void,
  label?: string
): () => void;
export function safeOnSnapshot<T>(
  queryRef: Query<T>,
  onNext: (snapshot: QuerySnapshot<T>) => void,
  label?: string
): () => void;
export function safeOnSnapshot(
  ref: any,
  onNext: (snapshot: any) => void,
  label = "Firestore Config"
) {
  return onSnapshot(
    ref,
    onNext,
    (err: Error) => console.warn(`[${label} Notice]:`, err.message)
  );
}
