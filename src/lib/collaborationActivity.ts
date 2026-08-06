import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";

export type CollaborationActivityType = "TASK_CREATED" | "TASK_COMPLETED" | "EVENT_CREATED";

export interface LogCollaborationActivityParams {
  type: CollaborationActivityType;
  actor_name: string;
  target_title: string;
  branch_id?: string;
}

export async function logCollaborationActivity(
  userCompanyCode: string,
  data: LogCollaborationActivityParams
) {
  if (!db || !userCompanyCode) return;
  try {
    const colRef = collection(db, "Companies", userCompanyCode, "CollaborationActivity");
    await addDoc(colRef, {
      ...data,
      company_code: userCompanyCode,
      created_at: serverTimestamp(),
    });
  } catch (error) {
    console.error("Failed to log collaboration activity:", error);
  }
}
