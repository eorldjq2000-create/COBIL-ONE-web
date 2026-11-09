import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import type { PortalDocumentAccessDto, PortalSessionContext } from './types';
import { parsePaginationParams } from './queries';

export interface PortalFileRecord {
  id: string;
  bucket: string;
  object_key: string;
  mime_type: string;
  original_name: string;
}

export async function getPortalDocumentDownload(
  client: PoolClient,
  session: PortalSessionContext,
  documentId: string
): Promise<{ file: PortalFileRecord; access: PortalDocumentAccessDto }> {
  const result = await client.query(
    `SELECT pda.id AS access_id,
            pda.portal_principal_id,
            pda.document_type,
            pda.document_id,
            pda.published_at,
            pda.expires_at,
            fo.id AS file_id,
            fo.bucket,
            fo.object_key,
            fo.mime_type,
            fo.original_name
     FROM app.portal_document_access pda
     JOIN app.file_object fo ON fo.id = pda.document_id AND fo.company_id = pda.company_id
     WHERE pda.company_id = $1
       AND pda.portal_principal_id = $2
       AND (pda.document_id = $3 OR pda.id = $3)
       AND pda.published_at <= clock_timestamp()
       AND (pda.expires_at IS NULL OR pda.expires_at > clock_timestamp())
       AND pda.cancelled_at IS NULL
       AND fo.status = 'AVAILABLE'`,
    [session.companyId, session.principalId, documentId]
  );

  if (result.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '문서를 찾을 수 없거나 접근 권한이 없습니다');
  }

  const row = result.rows[0];
  return {
    file: {
      id: row.file_id,
      bucket: row.bucket,
      object_key: row.object_key,
      mime_type: row.mime_type,
      original_name: row.original_name,
    },
    access: {
      id: row.access_id,
      portal_principal_id: row.portal_principal_id,
      document_type: row.document_type,
      document_id: row.document_id,
      published_at: row.published_at,
      expires_at: row.expires_at,
      original_name: row.original_name,
      mime_type: row.mime_type,
    },
  };
}

export async function listPortalDocuments(
  client: PoolClient,
  session: PortalSessionContext,
  params: Record<string, any>
): Promise<{ rows: PortalDocumentAccessDto[]; total: number }> {
  const { limit, offset } = parsePaginationParams(params);
  const rowsRes = await client.query(
    `SELECT pda.id, pda.portal_principal_id, pda.document_type,
            pda.document_id, pda.published_at, pda.expires_at,
            fo.original_name, fo.mime_type
     FROM app.portal_document_access pda
     JOIN app.file_object fo ON fo.id = pda.document_id AND fo.company_id = pda.company_id
     WHERE pda.company_id = $1
       AND pda.portal_principal_id = $2
       AND pda.published_at <= clock_timestamp()
       AND (pda.expires_at IS NULL OR pda.expires_at > clock_timestamp())
       AND pda.cancelled_at IS NULL
       AND fo.status = 'AVAILABLE'
     ORDER BY pda.published_at DESC
     LIMIT $3 OFFSET $4`,
    [session.companyId, session.principalId, limit, offset]
  );

  const countRes = await client.query(
    `SELECT COUNT(*)::int AS count
     FROM app.portal_document_access pda
     WHERE pda.company_id = $1
       AND pda.portal_principal_id = $2
       AND pda.published_at <= clock_timestamp()
       AND (pda.expires_at IS NULL OR pda.expires_at > clock_timestamp())
       AND pda.cancelled_at IS NULL`,
    [session.companyId, session.principalId]
  );

  return {
    rows: rowsRes.rows,
    total: countRes.rows[0]?.count || 0,
  };
}
