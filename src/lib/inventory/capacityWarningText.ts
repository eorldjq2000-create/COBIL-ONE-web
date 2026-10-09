/**
 * capacityWarningText.ts
 * 입고 용량 초과 경고 템플릿 치환 순수 함수
 */

export interface CapacityWarningInfo {
  capacity: number;
  used: number;
  incomingPallets: number;
}

export function formatCapacityWarning(
  template: string,
  w: CapacityWarningInfo | { capacity?: number; used?: number; incomingPallets?: number }
): string {
  const cap = w?.capacity ?? 0;
  const used = w?.used ?? 0;
  const inc = w?.incomingPallets ?? (w as { incoming?: number })?.incoming ?? 0;
  const tpl = template || '입고 후 창고 용량을 넘습니다({used}+{incoming}/{capacity} 파렛트)';

  return tpl
    .replace(/{used}/g, String(used))
    .replace(/{incoming}/g, String(inc))
    .replace(/{capacity}/g, String(cap));
}
