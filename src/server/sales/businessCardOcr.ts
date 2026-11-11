import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import { getObjectStore } from '../storage/objectStore';
import { lockAndAssertFeatureTokens, debitFeatureTokens } from '../ai/w4/tokens';
import type { BusinessCardOcrInput } from './types';
import {
  validateMagicBytes,
  sanitizeMetadataAndPreprocess,
  sanitizeExtractedFields,
} from './businessCardPayload';
import {
  verifyNoticeConsent,
  recordOcrExtractionLog,
  getOcrExtractionResult,
} from './businessCardJob';
import { callGeminiBusinessCard } from './businessCardGemini';
import { findCachedBusinessCard } from './businessCardCache';

export async function processBusinessCardOcr(
  client: PoolClient,
  companyId: string,
  branchId: string | null,
  memberId: string,
  input: BusinessCardOcrInput
) {
  // 1. 고지 버전 및 동의 증거 엄격 검증
  verifyNoticeConsent(input.notice_version, input.consent_acknowledged);

  // 2. 파일 메타데이터 및 테넌트 소유권 확인
  const fileRes = await client.query(
    `SELECT id, bucket, object_key, mime_type, size_bytes, status, sha256
     FROM app.file_object
     WHERE id = $1 AND company_id = $2`,
    [input.file_id, companyId]
  );

  if (fileRes.rowCount === 0) {
    throw new HttpError(404, 'FILE_NOT_FOUND', '파일을 찾을 수 없거나 타사 소유 파일입니다');
  }

  const file = fileRes.rows[0];
  if (file.status !== 'AVAILABLE') {
    throw new HttpError(400, 'FILE_NOT_AVAILABLE', '사용 가능한 상태의 파일이 아닙니다');
  }

  const selectedFields = input.selected_fields || ['company_name', 'contact_name', 'email'];
  const cached = await findCachedBusinessCard(client, companyId, file.sha256 ?? null, selectedFields);
  if (cached) {
    return { ocr_job_id: cached.id, file_id: input.file_id, parsed_fields: cached.parsed_fields, selected_fields: selectedFields, status: 'SUCCESS', cached: true };
  }

  const tokenCost = await lockAndAssertFeatureTokens(client, companyId, 'ocr_business_card');

  // 3. 파일 바이너리 로드 및 매직 바이트 검증 (읽기 실패는 실패로 — 가짜 이미지로 대체하지 않는다)
  let buffer: Buffer;
  try {
    buffer = Buffer.from(await getObjectStore().get(file.object_key));
  } catch {
    throw new HttpError(503, 'FILE_READ_FAILED', '파일을 읽을 수 없습니다. 잠시 후 다시 시도해 주세요');
  }

  validateMagicBytes(buffer);
  const sanitizedBuffer = sanitizeMetadataAndPreprocess(buffer);

  const parsedRaw = await callGeminiBusinessCard(sanitizedBuffer, file.mime_type, selectedFields);

  // 6. 민감정보 마스킹 및 선택된 필드만 추출
  const sanitizedFields = sanitizeExtractedFields(parsedRaw, selectedFields);

  // 7. 추출 로그 WORM 기록
  const logId = await recordOcrExtractionLog(
    client,
    companyId,
    branchId,
    input.file_id,
    sanitizedFields,
    'SUCCESS'
  );

  await debitFeatureTokens(client, {
    companyId,
    memberId,
    eventType: 'OCR_USAGE',
    sourceType: 'ocr_extraction_log',
    sourceId: logId,
    idempotencyKey: 'ocr_business_card:' + logId,
    cost: tokenCost,
  });

  return {
    ocr_job_id: logId,
    file_id: input.file_id,
    parsed_fields: sanitizedFields,
    selected_fields: selectedFields,
    status: 'SUCCESS',
    cached: false,
  };
}

export { getOcrExtractionResult };
