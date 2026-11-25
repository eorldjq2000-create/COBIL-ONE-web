import { onSnapshot, DocumentReference, Query, DocumentData, QuerySnapshot, DocumentSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";

export function safeOnSnapshot<T = DocumentData>(
  docOrQuery: DocumentReference<T> | Query<T>,
  onNext: (snapshot: any) => void,
  label = "Firestore Subscription"
) {
  if (isLocalInstallMode() || !db) {
    return () => {};
  }
  return onSnapshot(
    docOrQuery as any,
    onNext,
    (err: Error) => {
      console.warn(`[${label} Notice]:`, err.message);
    }
  );
}
