export const MAX_UPLOAD_SIZE = 10 * 1024 * 1024; // 10MB
export const ALLOWED_EXTENSIONS = ['.xlsx', '.xls'];
export const ALLOWED_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
];

export const MAX_SHEETS = 20;
export const MAX_ROWS = 10000;
export const BATCH_CHUNK_SIZE = 400;

export interface ExcelInventoryRow {
  자재명?: string;
  item_name?: string;
  "바코드(SKU)"?: string;
  바코드?: string;
  sku_code?: string;
  규격?: string;
  spec?: string;
  보관위치?: string;
  위치?: string;
  location?: string;
  품목구분?: string;
  자재유형?: string;
  item_type?: string;
  유통기한?: string;
  expiration_date?: string;
  수량?: number | string;
  quantity?: number | string;
  안전재고?: number | string;
  safety_stock?: number | string;
  단가?: number | string;
  price?: number | string;
  단위?: string;
  unit?: string;
  [key: string]: any;
}

export function validateMagicBytes(buffer: Buffer, ext: string): string | null {
  if (ext === '.xlsx') {
    if (
      buffer.length < 4 ||
      buffer[0] !== 0x50 ||
      buffer[1] !== 0x4b ||
      buffer[2] !== 0x03 ||
      buffer[3] !== 0x04
    ) {
      return '올바른 .xlsx 파일 시그니처(PK..)가 아닙니다. 손상되었거나 위조된 파일입니다.';
    }
  } else if (ext === '.xls') {
    const oleHeader = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    if (
      buffer.length < 8 ||
      !oleHeader.every((byte, idx) => buffer[idx] === byte)
    ) {
      return '올바른 .xls 파일 시그니처(OLE)가 아닙니다. 손상되었거나 위조된 파일입니다.';
    }
  }
  return null;
}

export function validateSpreadsheetFile(fileToValidate: File, buffer?: Buffer): string | null {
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
  if (buffer) {
    const magicError = validateMagicBytes(buffer, ext);
    if (magicError) return magicError;
  }
  return null;
}
