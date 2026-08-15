export const MAX_UPLOAD_SIZE = 10 * 1024 * 1024; // 10MB
export const ALLOWED_EXTENSIONS = ['.xlsx', '.xls'];
export const ALLOWED_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
];

export function validateSpreadsheetFile(fileToValidate: File): string | null {
  if (fileToValidate.size > MAX_UPLOAD_SIZE) {
    return `파일 크기가 너무 큽니다 (최대 ${MAX_UPLOAD_SIZE / 1024 / 1024}MB).`;
  }
  const ext = fileToValidate.name.toLowerCase().match(/\.[^.]+$/)?.[0];
  if (!ext || !ALLOWED_EXTENSIONS.includes(ext)) {
    return '지원하지 않는 파일 형식입니다 (.xlsx, .xls만 허용).';
  }
  if (fileToValidate.type && !ALLOWED_MIME_TYPES.includes(fileToValidate.type)) {
    return '파일 형식(MIME)이 스프레드시트가 아닙니다.';
  }
  return null;
}
