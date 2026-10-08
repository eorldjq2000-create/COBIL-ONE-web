export interface CameraDevice {
  id: string;
  label?: string;
  [key: string]: unknown;
}

/**
 * 카메라 목록에서 후면(back/rear) 카메라를 선택한다.
 * 빈 배열이거나 label이 없는 경우 안전하게 undefined를 반환한다.
 */
export function pickCamera(cameras: unknown): CameraDevice | undefined {
  if (!Array.isArray(cameras) || cameras.length === 0) {
    return undefined;
  }
  return cameras.find((c: any) => {
    if (!c || typeof c.label !== 'string') return false;
    const lower = c.label.toLowerCase();
    return lower.includes('back') || lower.includes('rear');
  });
}
