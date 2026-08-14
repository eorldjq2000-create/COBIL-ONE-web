import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { PendingAction } from "./types";

export const moveToDLQ = async (action: PendingAction, reason: string) => {
  try {
    // 🚀 [Phase 9.0] System_DLQ 어드민 관제 데이터 전송
    if (typeof window !== 'undefined' && navigator.onLine) {
      await addDoc(collection(db, "System_DLQ"), {
        original_collection: action.collectionName,
        payload_data: action.data,
        error_message: reason,
        user_uid: auth.currentUser?.uid || null,
        company_code: action.company_code || null,
        attempted_at: serverTimestamp()
      });
      
      // 🚀 [Phase 11.0 - 3. DLQ 실패 '침묵' 해소 (UX & Auto-Restore)]
      const uid = auth.currentUser?.uid || action.company_code; // 사번이나 uid 기준
      if (uid) {
        await addDoc(collection(db, "Users", uid, "Notifications"), {
          type: "dlq_alert",
          title: "오프라인 전표 등록 실패",
          message: `권한 문제 또는 에러로 기안이 취소되었습니다. (${reason})`,
          payload_data: action.data, // 💡 [Phase 11.0] 원클릭 폼 복원(Auto-Restore)용 원본 보존
          collectionName: action.collectionName,
          status: "unread",
          created_at: serverTimestamp(),
          auto_restore_available: true
        });
      }
    }
  } catch (e) {
    console.error("전송 실패 보관함 이송 실패", e);
  }
};
