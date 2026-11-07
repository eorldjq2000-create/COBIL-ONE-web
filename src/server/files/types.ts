export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50MB
export const UPLOAD_SESSION_TTL_SEC = 15 * 60; // 15분
export const DOWNLOAD_URL_TTL_SEC = 5 * 60; // 5분

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/x-hwp',
  'application/haansofthwp',
  'text/plain',
]);

export interface UploadIntentInput {
  original_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  owner_type: string;
  owner_id: string;
  purpose: string;
}

export interface FileObjectRecord {
  id: string;
  company_id: string;
  branch_id?: string | null;
  bucket: string;
  object_key: string;
  original_name: string;
  mime_type: string;
  size_bytes: string | number;
  sha256?: Buffer | null;
  status: 'PENDING_UPLOAD' | 'AVAILABLE' | 'QUARANTINED' | 'RETENTION_LOCKED' | 'PURGE_PENDING' | 'PURGED';
  data_class?: string | null;
}

export interface FileUploadSessionRecord {
  id: string;
  company_id: string;
  file_object_id: string;
  upload_token_hash: Buffer;
  expires_at: Date;
  completed_at?: Date | null;
  expected_size_bytes: string | number;
  expected_sha256?: Buffer | null;
  owner_type: string | null;
  owner_id: string | null;
  purpose: string | null;
}
