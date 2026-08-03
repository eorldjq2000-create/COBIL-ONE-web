import { onSnapshot, DocumentReference, Query, DocumentData, QuerySnapshot, DocumentSnapshot } from "firebase/firestore";

export function safeOnSnapshot<T = DocumentData>(
  docOrQuery: DocumentReference<T> | Query<T>,
  onNext: (snapshot: any) => void,
  label = "Firestore Subscription"
) {
  return onSnapshot(
    docOrQuery as any,
    onNext,
    (err: Error) => {
      console.warn(`[${label} Notice]:`, err.message);
    }
  );
}
