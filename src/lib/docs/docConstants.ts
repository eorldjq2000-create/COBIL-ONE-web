export const DOC_QUOTA_BYTES = 5 * 1024 * 1024 * 1024; // 5GB 고정 (D-DOC-1)
export const MAX_DOC_FILE_BYTES = 50 * 1024 * 1024; // 50MB
export const PRESIGNED_URL_EXPIRES_IN = 300; // 5분 만료

export const ALLOWED_MIME_MAP: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/x-hwp': 'hwp',
  'application/haansofthwp': 'hwp',
  'text/plain': 'txt',
};

export const ALLOWED_MIMES = new Set(Object.keys(ALLOWED_MIME_MAP));
export const ALLOWED_EXTS = new Set(Object.values(ALLOWED_MIME_MAP));

export const DOC_RATE_LIMITS = {
  LIST_DOCS: 60,
  GET_FOLDERS: 60,
  DOWNLOAD: 60,
  CREATE_FOLDER: 20,
  UPDATE_FOLDER: 20,
  UPLOAD_INTENT: 20,
  COMMIT_VERSION: 20,
  LINK_DOC: 20,
  UPDATE_DOC: 20,
  DELETE_DOC: 10,
} as const;
