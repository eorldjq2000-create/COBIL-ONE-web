import { logAuditAction } from '@/utils/auditLogger';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export type DocAuditActionType =
  | 'DOC_FOLDER_CREATE'
  | 'DOC_FOLDER_UPDATE'
  | 'DOC_UPLOAD'
  | 'DOC_DOWNLOAD'
  | 'DOC_LINK'
  | 'DOC_ARCHIVE'
  | 'DOC_DELETE'
  | 'DOC_LEGAL_HOLD';

export interface DocAuditPayload {
  company_code: string;
  branchCode?: string;
  uid: string;
  name?: string;
  rank?: string;
  action: DocAuditActionType;
  documentId: string;
  metadata?: Record<string, unknown>;
}

export async function recordDocAudit(
  payload: DocAuditPayload,
  tx?: any,
  db?: any
): Promise<void> {
  const safeMeta = { ...(payload.metadata || {}) };
  // 서명 URL, 파일 본문 등 민감 정보 제거 보장
  delete (safeMeta as any).url;
  delete (safeMeta as any).upload_url;
  delete (safeMeta as any).download_url;
  delete (safeMeta as any).file_content;

  // 1. AuditLogs 컬렉션 기록 (트랜잭션 연계)
  if (tx && db) {
    try {
      const mapAction = (a: DocAuditActionType): 'CREATE' | 'UPDATE' | 'DELETE' => {
        if (a === 'DOC_FOLDER_CREATE' || a === 'DOC_UPLOAD' || a === 'DOC_LINK') return 'CREATE';
        if (a === 'DOC_DELETE') return 'DELETE';
        return 'UPDATE';
      };

      logAuditAction(tx, db, {
        company_code: payload.company_code,
        branchCode: payload.branchCode || 'HQ',
        uid: payload.uid,
        name: payload.name || 'DocUser',
        rank: payload.rank || 'Staff',
        module: `DOC_${payload.action}`,
        action: mapAction(payload.action),
        documentId: payload.documentId,
        afterData: safeMeta,
      });
    } catch (err) {
      console.warn('[DocAudit] Failed to log audit action:', err);
    }
  }

  // 2. WORM 무결성 체인 감사로그 기록
  try {
    const wormAction = (a: DocAuditActionType): 'CREATE' | 'UPDATE' | 'DELETE' => {
      if (a === 'DOC_FOLDER_CREATE' || a === 'DOC_UPLOAD' || a === 'DOC_LINK') return 'CREATE';
      if (a === 'DOC_DELETE') return 'DELETE';
      return 'UPDATE';
    };

    await logWORMEvent({
      company_code: payload.company_code,
      operator_uid: payload.uid,
      actionType: wormAction(payload.action),
      targetModule: 'DOC_LIBRARY',
      targetId: payload.documentId,
      reason: payload.action,
      changesAfter: safeMeta,
    });
  } catch (err) {
    console.warn('[DocAudit] WORM chain log skipped/failed:', err);
  }
}
