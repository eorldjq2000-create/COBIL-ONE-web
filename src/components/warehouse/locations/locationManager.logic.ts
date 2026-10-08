export function getErrorMessageByCode(code: string, t: (key: string) => string): string {
  switch (code) {
    case 'CODE_TAKEN':
      return t('이미 쓰는 위치 코드입니다');
    case 'WAREHOUSE_NOT_FOUND':
      return t('창고를 찾을 수 없습니다');
    case 'BRANCH_FORBIDDEN':
      return t('해당 지점 창고에 접근할 권한이 없습니다');
    case 'LOCATION_NOT_FOUND':
      return t('위치를 찾을 수 없습니다');
    case 'INVALID_CODE':
      return t('유효하지 않은 위치 코드 형식입니다');
    case 'PERMISSION_DENIED':
      return t('권한이 없습니다');
    case 'INVALID_REQUEST':
      return t('입력값이 올바르지 않습니다');
    default:
      return t('오류가 발생했습니다');
  }
}

export function sortLocations<T extends { code_norm: string; is_active?: boolean }>(
  locations: T[],
  sortBy: 'code' | 'status' = 'code'
): T[] {
  return [...locations].sort((a, b) => {
    if (sortBy === 'status' && a.is_active !== b.is_active) {
      return a.is_active ? -1 : 1;
    }
    return (a.code_norm || '').localeCompare(b.code_norm || '');
  });
}

export function previewNormalizedCode(code: string): {
  normalized: string;
  isValid: boolean;
  error?: 'EMPTY' | 'TOO_LONG' | 'INVALID_CHARS';
} {
  const trimmed = code.trim().replace(/\s+/g, '').toUpperCase();
  if (!trimmed) {
    return { normalized: '', isValid: false, error: 'EMPTY' };
  }
  if (trimmed.length > 30) {
    return { normalized: trimmed, isValid: false, error: 'TOO_LONG' };
  }
  if (!/^[A-Z0-9-_.]+$/.test(trimmed)) {
    return { normalized: trimmed, isValid: false, error: 'INVALID_CHARS' };
  }
  return { normalized: trimmed, isValid: true };
}
