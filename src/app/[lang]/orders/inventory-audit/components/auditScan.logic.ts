import type { AuditInput } from "@/hooks/useInventoryAudit";
import { v2List } from '@/lib/v2/client';

/**
 * 앞뒤 공백 제거 후 input.item_id === code 인 품목 ID 반환.
 * 없거나 빈 코드인 경우 null 반환.
 */
export function matchAuditItemId(inputs: AuditInput[], code: string): string | null {
  if (!code) return null;
  const trimmed = code.trim();
  if (!trimmed) return null;
  const found = inputs.find((input) => input.item_id === trimmed);
  return found ? found.item_id : null;
}

/**
 * 스캔된 수량을 계산하고 새 scanned 객체를 반환.
 * 처음 찍은 품목이면 1, 이미 찍었으면 이전 값 +1. 원본 객체 불변.
 */
export function nextScanQty(
  scanned: Record<string, number>,
  itemId: string
): { qty: number; scanned: Record<string, number> } {
  const current = scanned[itemId] ?? 0;
  const qty = current + 1;
  return {
    qty,
    scanned: { ...scanned, [itemId]: qty },
  };
}

export interface ResolveScanResult {
  status: "NOT_FOUND" | "FOUND";
  targetId?: string;
  itemName?: string;
  qty?: number;
  nextScanned?: Record<string, number>;
}

export async function resolveScanAuditItem(
  rawCode: string,
  auditInputs: AuditInput[],
  scannedCounts: Record<string, number>,
  loadBarcodes: (code: string) => Promise<readonly { item_id: string }[]> = async code =>
    (await v2List<{ item_id: string }>('item-barcodes', { filters: { barcode: code } })).rows,
): Promise<ResolveScanResult> {
  const code = rawCode.trim();
  if (!code) return { status: "NOT_FOUND" };

  let targetId = matchAuditItemId(auditInputs, code);
  if (!targetId) {
    try {
      const barcodes = await loadBarcodes(code);
      const candidates = [...new Set(barcodes.map(row => row.item_id))];
      if (candidates.length === 1) targetId = matchAuditItemId(auditInputs, candidates[0]);
    } catch {
      // ignore
    }
  }

  if (!targetId) return { status: "NOT_FOUND" };

  const { qty, scanned: nextScanned } = nextScanQty(scannedCounts, targetId);
  const matched = auditInputs.find((i) => i.item_id === targetId);
  return {
    status: "FOUND",
    targetId,
    itemName: matched ? matched.item_name : targetId,
    qty,
    nextScanned,
  };
}
