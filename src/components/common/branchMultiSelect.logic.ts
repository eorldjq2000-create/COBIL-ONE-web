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
  if (!uid || typeof uid !== "string") return selected;
  const cleanUid = uid.trim();
  if (!cleanUid) return selected;

  if (checked) {
    if (selected.includes(cleanUid)) {
      return selected;
    }
    if (selected.length >= max) {
      return selected;
    }
    return [...selected, cleanUid];
  }
  return selected.filter((id) => id !== cleanUid);
}

/**
 * 선택된 지점 목록을 쿼리 파라미터 값으로 변환한다.
 * 0개이면 null (전체 보기 의미), 그 외는 쉼표로 연결된 문자열 반환.
 */
export function toBranchesParam(selected: string[]): string | null {
  if (!Array.isArray(selected) || selected.length === 0) {
    return null;
  }
  const filtered = selected
    .filter((id) => typeof id === "string" && id.trim().length > 0)
    .map((id) => id.trim());
  if (filtered.length === 0) {
    return null;
  }
  return filtered.join(",");
}
