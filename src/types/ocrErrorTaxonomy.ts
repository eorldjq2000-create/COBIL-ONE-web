/**
 * OCR Enterprise Error Taxonomy System
 */

export type OcrErrorCode =
  | 'ERR_OCR_400_CORRUPT'         // File signature mismatch or spoofed extension
  | 'ERR_OCR_402_LIMIT'           // Insufficient AI coin token balance
  | 'ERR_OCR_409_CONFLICT'        // Optimistic locking version mismatch
  | 'ERR_OCR_503_FAILOVER'        // Primary provider failed, failover to secondary succeeded
  | 'ERR_OCR_500_PARSING_FAILED'; // All OCR models failed

export interface OcrErrorPayload {
  code: OcrErrorCode;
  message: string;
  details?: any;
}

export class OcrError extends Error {
  code: OcrErrorCode;
  constructor(code: OcrErrorCode, message: string) {
    super(message);
    this.name = 'OcrError';
    this.code = code;
  }
}

