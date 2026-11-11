import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import { safeFetch } from '../outbound/send';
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
    `SELECT id, bucket, object_key, mime_type, size_bytes, status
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

  // 4. 선택 항목 외 영역 차단 및 외부 전송 페이로드 구성
  const selectedFields = input.selected_fields || ['company_name', 'contact_name', 'email'];
  const endpoint = process.env.OCR_ENDPOINT;
  const ocrKey = process.env.OCR_API_KEY;
  if (!endpoint || !ocrKey) {
    throw new HttpError(503, 'OCR_NOT_CONFIGURED', '명함 인식 서비스가 설정되지 않았습니다');
  }

  // 5. 공용 전송 함수(safeFetch)만 경유하여 외부 송신
  let parsedRaw: Record<string, unknown> = {};
  try {
    const res = await safeFetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ocrKey}`,
      },
      body: JSON.stringify({
        image_base64: sanitizedBuffer.toString('base64'),
        requested_fields: selectedFields,
      }),
      allowedKeys: ['image_base64', 'requested_fields'],
      timeoutMs: 15000,
    });

    if (!res.ok) {
      throw new HttpError(502, 'OCR_PROVIDER_ERROR', '명함 인식 서비스와의 통신에 실패했습니다');
    }
    const data = await res.json();
    parsedRaw = (data && (data.fields || data.data || data)) || {};
  } catch (err: any) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, 'OCR_PROVIDER_ERROR', '명함 인식 서비스와의 통신에 실패했습니다');
  }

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
  };
}

export { getOcrExtractionResult };
