import type { PendingAction, FileUploadState } from "./types";
import { apiFetch } from "@/lib/apiClient";

export interface UploadIntentInput {
  original_name: string;
  mime_type: string;
  size_bytes: number;
  sha256?: string;
  owner_type: string;
  owner_id: string;
  purpose: string;
}

export async function createUploadIntent(
  input: UploadIntentInput,
  companyId?: string | null
): Promise<{ file_id: string; upload_url: string; upload_token: string; expires_at: string }> {
  const headers: Record<string, string> = {};
  if (companyId) headers["x-company-id"] = companyId;

  const res = await apiFetch("/api/v2/files/upload-intent", {
    method: "POST",
    headers,
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    const err: any = new Error("FILE_INTENT_FAILED");
    err.status = res.status;
    throw err;
  }
  return await res.json();
}

export async function uploadBinary(
  uploadUrl: string,
  uploadToken: string,
  base64Data: string
): Promise<void> {
  const normalizedUrl = uploadUrl.startsWith("/api/")
    ? uploadUrl
    : `/api/v2/files/upload-stream?target=${encodeURIComponent(uploadUrl)}`;

  const res = await apiFetch(normalizedUrl, {
    method: "PUT",
    headers: {
      "Content-Type": "application/octet-stream",
      "X-Upload-Token": uploadToken,
    },
    body: base64Data,
  });

  if (!res.ok) {
    const err: any = new Error("FILE_UPLOAD_FAILED");
    err.status = res.status;
    throw err;
  }
}

export async function completeUpload(
  fileId: string,
  companyId?: string | null
): Promise<{ id: string; status: string }> {
  const headers: Record<string, string> = {};
  if (companyId) headers["x-company-id"] = companyId;

  const res = await apiFetch(`/api/v2/files/${encodeURIComponent(fileId)}/complete`, {
    method: "POST",
    headers,
  });

  if (!res.ok) {
    const err: any = new Error("FILE_COMPLETE_FAILED");
    err.status = res.status;
    throw err;
  }
  return await res.json();
}

/**
 * 단계별(intent -> upload -> complete) 멱등 첨부 파이프라인.
 * 실패 시 완료된 단계는 action.fileUploads에 보존되어 재시도 시 중복 생성을 원천 차단한다.
 */
export async function processActionFiles(
  action: PendingAction,
  companyId?: string | null
): Promise<{ allCompleted: boolean; fileMap: Record<string, string> }> {
  if (!action.offline_files || action.offline_files.length === 0) {
    return { allCompleted: true, fileMap: {} };
  }

  if (!action.fileUploads) {
    action.fileUploads = {};
  }

  const fileMap: Record<string, string> = {};

  for (const f of action.offline_files) {
    let state = action.fileUploads[f.keyPath];
    if (!state) {
      state = { keyPath: f.keyPath };
      action.fileUploads[f.keyPath] = state;
    }

    // 1단계: intent (이미 발급되었으면 스킵하여 중복 생성 방어)
    if (!state.file_id) {
      const intentRes = await createUploadIntent(
        {
          original_name: "attachment.bin",
          mime_type: "application/octet-stream",
          size_bytes: f.base64.length,
          owner_type: action.collectionName,
          owner_id: action.id,
          purpose: "offline_sync_attachment",
        },
        companyId
      );
      state.file_id = intentRes.file_id;
      state.upload_url = intentRes.upload_url;
      state.upload_token = intentRes.upload_token;
      state.expires_at = intentRes.expires_at;
    }

    // 2단계: 바이너리 업로드 (이미 완료되었으면 스킵)
    if (!state.uploaded && state.upload_url && state.upload_token) {
      await uploadBinary(state.upload_url, state.upload_token, f.base64);
      state.uploaded = true;
    }

    // 3단계: complete 확인 (이미 검증되었으면 스킵)
    if (!state.verified && state.file_id) {
      const completeRes = await completeUpload(state.file_id, companyId);
      if (completeRes.status === "AVAILABLE" || completeRes.status === "COMPLETED") {
        state.verified = true;
      }
    }

    if (state.verified && state.file_id) {
      fileMap[f.keyPath] = state.file_id;
    } else {
      return { allCompleted: false, fileMap };
    }
  }

  return { allCompleted: true, fileMap };
}
