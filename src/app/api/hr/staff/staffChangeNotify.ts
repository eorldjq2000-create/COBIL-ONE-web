import { Firestore } from "firebase-admin/firestore";
import { NotificationTriggerService } from "@/services/notification-trigger.service";

export interface NotifyMasterParams {
  adminDb: Firestore;
  company_code: string;
  callerUid: string;
  callerRole?: string;
  targetUid: string;
  targetName: string;
  changedItems: string[];
}

export async function notifyMasterOfStaffChange({
  adminDb,
  company_code,
  callerRole,
  targetName,
  changedItems,
}: NotifyMasterParams): Promise<void> {
  if (callerRole === 'master') {
    return;
  }

  if (!changedItems || changedItems.length === 0) {
    return;
  }

  try {
    const masterDocs = await adminDb
      .collection("Users")
      .where("company_code", "==", company_code)
      .where("role", "==", "master")
      .get();

    const recipients = masterDocs.docs
      .map((d) => d.id?.trim())
      .filter((uid): uid is string => Boolean(uid && uid.length > 0));

    if (recipients.length === 0) {
      return;
    }

    const title = "직원 권한 변경";
    const message = `${targetName} 직원의 ${changedItems.join(', ')} 항목이 변경되었습니다.`;

    await NotificationTriggerService.sendNotification(company_code, {
      title,
      message,
      type: "INFO",
      recipients,
    });
  } catch (error) {
    console.error("[Notification] Master notification failed for staff change:", error);
  }
}
