import { auth } from "@/lib/firebase";
import { getAccessToken } from "@/lib/v2/auth";
import { PendingAction } from "./types";
import { resolveServerTs, isServerNewer } from "./flushClassify.logic";
import {
  resolveResourceMapping,
  filterAllowedFields,
} from "./resourceMap";

export { applySchemaMigrations } from "./flushClassify.logic";
export {
  V2_OFFLINE_RESOURCE_MAP,
  resolveResourceMapping,
  resolveResourceName,
  filterAllowedFields,
} from "./resourceMap";
export type { V2ResourceMapping } from "./resourceMap";

export async function checkServerWinsConflict(
  ref: any,
  action: PendingAction
): Promise<boolean> {
  if (!action.docId || action.type === "CREATE") return false;
  if (!ref) return false;
  try {
    const { getDoc } = await import("firebase/firestore");
    const snap = await getDoc(ref);
    if (!snap.exists()) return false;
    const serverData = snap.data() as any;
    const serverTs = resolveServerTs(serverData);
    const SAFE_MARGIN_MS = 1000;
    if (isServerNewer(serverTs, action.timestamp, SAFE_MARGIN_MS)) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function uploadOfflineFiles(action: PendingAction, migratedData: any): Promise<string[]> {
  const uploadedUrls: string[] = [];
  if (!action.offline_files || action.offline_files.length === 0) {
    return uploadedUrls;
  }

  try {
    const { getStorage, ref: storageRef, uploadString } = await import('firebase/storage');
    const uid = auth.currentUser?.uid;
    if (!uid || !action.company_code) throw new Error('STORAGE_UPLOAD_FAILED');
    const storage = getStorage();
    for (const fObj of action.offline_files) {
      const objectPath = `offline_uploads/${action.company_code}/${uid}/${action.id}_${fObj.keyPath}`;
      const fileRef = storageRef(storage, objectPath);
      await uploadString(fileRef, fObj.base64, 'data_url');
      uploadedUrls.push(objectPath);
      if (migratedData) migratedData[fObj.keyPath] = objectPath;
    }
    return uploadedUrls;
  } catch (storageErr) {
    console.error("Storage upload failed", storageErr);
    throw new Error('STORAGE_UPLOAD_FAILED');
  }
}

export async function executeV2Flush(
  action: PendingAction,
  migratedData: any,
  _uploadedUrls: string[] = []
): Promise<string> {
  const mapping = resolveResourceMapping(action);
  if (!mapping) {
    const err: any = new Error(`UNSUPPORTED_RESOURCE: No writable v2 resource mapping for ${action.collectionName}`);
    err.code = 'UNSUPPORTED_RESOURCE';
    throw err;
  }

  // 🚀 [PGR9-K7] 처음 만든 Idempotency-Key를 저장해 재전송에 그대로 쓴다
  const idempotencyKey = action.idempotency_key || action.id;
  const rowVersion = action.row_version ?? action.data?.row_version;
  const isUpdate = action.type === 'UPDATE' || (action.type === 'SET' && Boolean(action.docId));

  let method: 'POST' | 'PATCH';
  let path: string;
  let bodyPayload: Record<string, any>;

  if (isUpdate) {
    if (!action.docId || rowVersion === undefined || rowVersion === null) {
      const err: any = new Error('MISSING_ROW_VERSION: Update requires docId and row_version in queue item');
      err.code = 'MISSING_ROW_VERSION';
      throw err;
    }
    if (!mapping.updateFields || mapping.updateFields.length === 0) {
      const err: any = new Error(`RESOURCE_NOT_UPDATABLE: Resource ${mapping.resource} does not support updates`);
      err.code = 'RESOURCE_NOT_UPDATABLE';
      throw err;
    }
    method = 'PATCH';
    path = `/api/v2/r/${mapping.resource}/${encodeURIComponent(action.docId)}`;
    bodyPayload = filterAllowedFields(migratedData, mapping.updateFields);
    bodyPayload.row_version = Number(rowVersion);
  } else {
    method = 'POST';
    path = `/api/v2/r/${mapping.resource}`;
    bodyPayload = filterAllowedFields(migratedData, mapping.createFields);
    if (mapping.createFields.includes('idempotency_key') && !bodyPayload.idempotency_key) {
      bodyPayload.idempotency_key = idempotencyKey;
    }
  }

  const token = await getAccessToken().catch(() => '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Idempotency-Key': idempotencyKey,
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (action.company_code) headers['x-company-id'] = action.company_code;

  const res = await fetch(path, {
    method,
    headers,
    body: JSON.stringify(bodyPayload),
  });

  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({}));
    const errorMessage = errorBody?.error?.message || errorBody?.error || `HTTP_${res.status}`;
    const err: any = new Error(errorMessage);
    err.status = res.status;
    err.code = res.status === 409 ? (errorBody?.error?.code || 'CONFLICT') : errorBody?.error?.code || `HTTP_${res.status}`;
    throw err;
  }

  const result = await res.json().catch(() => ({}));
  if (typeof result?.id !== 'string' || !result.id.trim()) {
    const err: any = new Error('MISSING_RESPONSE_ID: v2 response did not contain a record id');
    err.code = 'MISSING_RESPONSE_ID';
    throw err;
  }
  return result.id;
}

/** @deprecated 하위 호환을 위한 래퍼 (v2Flush 호출) */
export async function executeCreateSync(
  action: PendingAction,
  migratedData: any,
  uploadedUrls: string[],
  _authCurrentUser?: any
): Promise<string> {
  return executeV2Flush(action, migratedData, uploadedUrls);
}
