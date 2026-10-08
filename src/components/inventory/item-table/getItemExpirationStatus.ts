import type { Item } from "@/hooks/useItemTable";
import { toKstDateString } from "@/lib/kst";
import { calcDaysDiff } from "@/lib/finance/agingBuckets";

export function getExpirationDays(
  expirationDate: string | undefined | null,
  todayKst: string = toKstDateString()
): number | null {
  const diff = calcDaysDiff(todayKst, expirationDate);
  if (diff === null) return null;
  return diff === 0 ? 0 : -diff;
}

export function getItemDisplayStatus(
  item: Item,
  todayKst: string = toKstDateString()
): string {
  const days = getExpirationDays(item.expiration_date, todayKst);
  if (days === null) {
    return item.status || "정상";
  }
  if (days < 0) {
    return "만료됨";
  }
  if (days <= 30) {
    return "임박";
  }
  return item.status || "정상";
}
