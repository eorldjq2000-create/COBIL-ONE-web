/**
 * 지점 체크박스 토글 로직.
 * - checked === true: 선택 목록에 uid 추가 (이미 있으면 무시, max 초과 시 추가하지 않음)
 * - checked === false: 선택 목록에서 uid 제거
 */
export function toggleBranch(
  selected: string[],
  uid: string,
  checked: boolean,
  max = 30
): string[] {
  if (checked) {
    if (selected.includes(uid)) {
      return selected;
    }
    if (selected.length >= max) {
      return selected;
    }
    return [...selected, uid];
  }
  return selected.filter((id) => id !== uid);
}

/**
 * 선택된 지점 목록을 쿼리 파라미터 값으로 변환한다.
 * 0개이면 null (전체 보기 의미), 그 외는 쉼표로 연결.
 */
export function toBranchesParam(selected: string[]): string | null {
  if (!Array.isArray(selected) || selected.length === 0) {
    return null;
  }
  return selected.join(',');
}
