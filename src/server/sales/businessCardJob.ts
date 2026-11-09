import type { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { HttpError } from '../http/errors';

export const CURRENT_NOTICE_VERSION = '2026-11-08-v1';
export const CURRENT_OCR_PROVIDER = process.env.OCR_PROVIDER || 'gemini';

export interface NoticeInfo {
  version: string;
  provider: string;
  purpose: string;
  retention: string;
  allowed_fields: string[];
}

export function getCurrentNoticeInfo(): NoticeInfo {
  return {
    version: CURRENT_NOTICE_VERSION,
    provider: CURRENT_OCR_PROVIDER,
    purpose: '영업 명함 연락처 등록을 위한 광학 문자 인식(OCR) 및 텍스트 자동 추출',
    retention: '추출 완료 즉시 원본 폐기, 추출 로그는 30일 후 자동 삭제',
    allowed_fields: ['company_name', 'contact_name', 'email', 'phone', 'address', 'title'],
  };
}

export function verifyNoticeConsent(noticeVersion: string, consentAcknowledged: boolean): void {
  if (noticeVersion !== CURRENT_NOTICE_VERSION || !consentAcknowledged) {
    throw new HttpError(
      400,
      'NOTICE_OUTDATED_OR_UNACKNOWLEDGED',
      '고지 내용이 변경되었거나 개인정보 처리에 동의하지 않았습니다. 최신 고지를 확인해 주세요'
    );
  }
}

export async function recordOcrExtractionLog(
  client: PoolClient,
  companyId: string,
  branchId: string | null,
  fileObjectId: string,
  parsedFields: Record<string, unknown>,
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED' = 'SUCCESS'
): Promise<string> {
  const logId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.ocr_extraction_log (
      id, company_id, branch_id, source_type, file_object_id,
      provider, raw_text, parsed_fields, confidence_score, status
    ) VALUES ($1, $2, $3, 'BUSINESS_CARD', $4, $5, $6, $7, $8, $9)`,
    [
      logId,
      companyId,
      branchId,
      fileObjectId,
      CURRENT_OCR_PROVIDER,
      '[REDACTED_ORIGINAL_TEXT]',
      JSON.stringify(parsedFields),
      95.0,
      status,
    ]
  );
  return logId;
}

export async function getOcrExtractionResult(
  client: PoolClient,
  companyId: string,
  logId: string
) {
  const res = await client.query(
    `SELECT id, source_type, file_object_id, provider, parsed_fields, confidence_score, status, created_at
     FROM app.ocr_extraction_log
     WHERE id = $1 AND company_id = $2`,
    [logId, companyId]
  );

  if (res.rowCount === 0) {
    throw new HttpError(404, 'OCR_RESULT_NOT_FOUND', 'OCR 추출 결과를 찾을 수 없습니다');
  }

  const row = res.rows[0];
  return {
    id: row.id,
    source_type: row.source_type,
    file_id: row.file_object_id,
    provider: row.provider,
    parsed_fields: row.parsed_fields,
    confidence_score: row.confidence_score ? Number(row.confidence_score) : null,
    status: row.status,
    created_at: row.created_at,
  };
}
