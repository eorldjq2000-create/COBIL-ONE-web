import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { DocumentVersionInput } from './types';

export async function createDocumentVersion(
  client: PoolClient,
  companyId: string,
  memberId: string,
  documentId: string,
  input: DocumentVersionInput
) {
  // 1. 부모 doc_document 및 폴더 ACL 조회 (행 잠금)
  const docRes = await client.query(
    `SELECT d.id, d.company_id, d.current_version, d.status, d.folder_id,
            f.status AS folder_status
     FROM app.doc_document d
     JOIN app.doc_folder f ON f.id = d.folder_id AND f.company_id = d.company_id
     WHERE d.id = $1::uuid AND d.company_id = $2::uuid
     FOR UPDATE OF d`,
    [documentId, companyId]
  );

  if (docRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '전자문서를 찾을 수 없습니다');
  }

  const doc = docRes.rows[0];
  if (doc.status !== 'ACTIVE') {
    throw new HttpError(409, 'CONFLICT', '활성 상태의 문서에만 새 버전을 등록할 수 있습니다');
  }

  // 문서 폴더 ACL 검증 (비활성/삭제 폴더 차단)
  if (doc.folder_status !== 'ACTIVE') {
    throw new HttpError(403, 'FORBIDDEN', '비활성화되었거나 접근할 수 없는 폴더의 문서입니다');
  }

  // 2. 낙관적 동시성 제어: 기대 버전 충돌 감지
  if (
    input.expected_version !== undefined &&
    doc.current_version !== input.expected_version
  ) {
    throw new HttpError(
      409,
      'CONFLICT',
      `문서 버전 충돌: 현재 버전(${doc.current_version})과 기대 버전(${input.expected_version})이 일치하지 않습니다`
    );
  }

  // 3. 파일 유효성, 상태(AVAILABLE), 크기 및 소유 검증
  const fileRes = await client.query(
    `SELECT id, status, size_bytes, bucket
     FROM app.file_object
     WHERE id = $1::uuid AND company_id = $2::uuid`,
    [input.file_object_id, companyId]
  );

  if (fileRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '첨부 파일을 찾을 수 없습니다');
  }

  const file = fileRes.rows[0];
  if (file.status !== 'AVAILABLE') {
    throw new HttpError(400, 'BAD_REQUEST', '사용 가능한(AVAILABLE) 파일만 등록할 수 있습니다');
  }

  const size = Number(file.size_bytes);
  if (size <= 0 || size > 100 * 1024 * 1024) {
    throw new HttpError(400, 'BAD_REQUEST', '허용되지 않는 파일 크기입니다 (1B ~ 100MB 범위 필요)');
  }

  // 4. 새 버전 번호 부여 및 버전 추가 (추가 전용 action)
  const nextVersion = doc.current_version + 1;
  const versionRes = await client.query(
    `INSERT INTO app.doc_version (
       id, company_id, document_id, version_no, file_object_id,
       change_summary, created_by_member_id
     ) VALUES (
       app.uuidv7(), $1::uuid, $2::uuid, $3, $4::uuid, $5, $6::uuid
     ) RETURNING *`,
    [
      companyId,
      documentId,
      nextVersion,
      input.file_object_id,
      input.change_summary ?? null,
      memberId,
    ]
  );

  // 5. 부모 current_version 원자적 갱신
  await client.query(
    `UPDATE app.doc_document
     SET current_version = $1, updated_at = clock_timestamp()
     WHERE id = $2::uuid AND company_id = $3::uuid`,
    [nextVersion, documentId, companyId]
  );

  // 6. 이벤트 신호 발행 (outbox)
  await client.query(
    `INSERT INTO app.outbox_event (
       id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
     ) VALUES (
       app.uuidv7(), $1::uuid, 'doc_version_created', 'doc_document', $2::uuid, $3, json_build_object(
         'document_id', $2::text,
         'version_no', $4::int,
         'member_id', $5::text
       )
     )`,
    [companyId, documentId, `${documentId}:v${nextVersion}`, nextVersion, memberId]
  );

  return versionRes.rows[0];
}
