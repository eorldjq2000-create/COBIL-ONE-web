import { auth } from "@/lib/firebase";
import { toast } from "sonner";
import { getDoc } from "firebase/firestore";
import { PendingAction } from "./types";
import { moveToDLQ } from "./moveToDLQ";
import { resolveServerTs, isServerNewer } from "./flushClassify.logic";

export { applySchemaMigrations } from "./flushClassify.logic";

export async function checkServerWinsConflict(
  ref: any,
  action: PendingAction
): Promise<boolean> {
  if (!action.docId || action.type === "CREATE") return false;

  const snap = await getDoc(ref);
  if (!snap.exists()) return false;

  const serverData = snap.data() as any;
  const serverTs = resolveServerTs(serverData);

  const SAFE_MARGIN_MS = 1000;
  if (isServerNewer(serverTs, action.timestamp, SAFE_MARGIN_MS)) {
    await moveToDLQ(action, "Server-Wins: Server has newer data.");
    toast.error("⛔ [오류] 서버 최신 버전과 충돌하여 동기화를 스킵하고 전송 실패 보관함으로 이송합니다.");
    return true;
  }

  return false;
}

export async function uploadOfflineFiles(action: PendingAction, migratedData: any): Promise<string[]> {
  const uploadedUrls: string[] = [];
  if (!action.offline_files || action.offline_files.length === 0) {
    return uploadedUrls;
  }

  try {
    const { getStorage, ref: storageRef, uploadString, getDownloadURL } = await import('firebase/storage');
    const uid = auth.currentUser?.uid;
    if (!uid || !action.company_code) throw new Error('STORAGE_UPLOAD_FAILED');
    const storage = getStorage();
    for (const fObj of action.offline_files) {
      const fileRef = storageRef(storage, `offline_uploads/${action.company_code}/${uid}/${action.id}_${fObj.keyPath}`);
      await uploadString(fileRef, fObj.base64, 'data_url');
      const url = await getDownloadURL(fileRef);
      uploadedUrls.push(url);
      if (migratedData) migratedData[fObj.keyPath] = url;
    }
    return uploadedUrls;
  } catch (storageErr) {
    console.error("Storage upload failed", storageErr);
    throw new Error('STORAGE_UPLOAD_FAILED');
  }
}

export async function executeCreateSync(
  action: PendingAction,
  migratedData: any,
  uploadedUrls: string[],
  authCurrentUser: any
): Promise<string> {
  let newDocId = `offline_tx_${action.id}`;
  const token = authCurrentUser ? await authCurrentUser.getIdToken() : '';

  if (action.collectionName === 'JournalEntries') {
    const res = await fetch('/api/finance/journal-entries', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'Idempotency-Key': action.id,
        'X-Offline-Sync': 'true'
      },
      body: JSON.stringify(migratedData)
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'REST API 큐 플러시 에러');
    newDocId = result.id || result.recordId || result.journalEntryId || newDocId;
  } else {
    const res = await fetch('/api/sync/universal', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'Idempotency-Key': action.id,
        'X-Offline-Sync': 'true'
      },
      body: JSON.stringify({
        actionType: action.type,
        targetCollection: action.collectionName,
        docId: action.docId,
        data: migratedData,
        storageUrls: uploadedUrls
      })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Universal Sync API 에러');
    newDocId = result.id || newDocId;
  }

  return newDocId;
}
