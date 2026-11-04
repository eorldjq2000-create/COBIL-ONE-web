import { DocumentStatus } from './docTypes';

export class DocTransitionError extends Error {
  public code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'DocTransitionError';
    this.code = code;
  }
}

export function assertDocTransition(
  from: DocumentStatus,
  to: DocumentStatus,
  legalHold = false
): void {
  if (from === to) return;

  if (legalHold && (to === 'ARCHIVED' || to === 'DELETED')) {
    throw new DocTransitionError(
      'LEGAL_HOLD',
      '법적 보존(Legal Hold) 설정된 문서는 보관 또는 삭제할 수 없습니다.'
    );
  }

  if (from === 'DELETED') {
    throw new DocTransitionError('INVALID_STATUS', '이미 삭제된 문서의 상태는 변경할 수 없습니다.');
  }

  const allowedNext: Record<DocumentStatus, DocumentStatus[]> = {
    ACTIVE: ['ARCHIVED', 'DELETED'],
    ARCHIVED: ['ACTIVE', 'DELETED'],
    DELETED: [],
  };

  const valid = allowedNext[from]?.includes(to);
  if (!valid) {
    throw new DocTransitionError(
      'INVALID_STATUS',
      `잘못된 문서 상태 전이: '${from}' -> '${to}'`
    );
  }
}
