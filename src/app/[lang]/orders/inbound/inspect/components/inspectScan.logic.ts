export interface InspectScanLine {
  item_id: string;
  item_name?: string;
  expected_qty: number;
  good_qty: number;
  defect_qty?: number;
  barcode?: string;
}

export type InspectScanStatus = 'OK' | 'OVER' | 'NOT_IN_ORDER';

export interface ApplyScanResult<T extends InspectScanLine = InspectScanLine> {
  status: InspectScanStatus;
  lines: T[];
  counts: Record<string, number>;
  matchedIndex?: number;
}

export function sanitizeExpectedQty(qty: unknown): number {
  if (typeof qty === 'string' && qty.trim() === '') return 0;
  const num = typeof qty === 'number' ? qty : Number(qty);
  if (isNaN(num) || num <= 0) return 0;
  return Math.floor(num);
}

export function applyScan<T extends InspectScanLine>(
  lines: T[],
  counts: Record<string, number> = {},
  resolvedItemId: string
): ApplyScanResult<T> {
  const currentCounts = counts ? { ...counts } : {};

  if (!resolvedItemId || typeof resolvedItemId !== 'string' || !resolvedItemId.trim()) {
    return {
      status: 'NOT_IN_ORDER',
      lines: Array.isArray(lines) ? lines.map((l) => ({ ...l })) : [],
      counts: currentCounts,
    };
  }

  if (!Array.isArray(lines) || lines.length === 0) {
    return {
      status: 'NOT_IN_ORDER',
      lines: [],
      counts: currentCounts,
    };
  }

  const trimmedId = resolvedItemId.trim();
  const matchingIndices: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]?.item_id === trimmedId) {
      matchingIndices.push(i);
    }
  }

  if (matchingIndices.length === 0) {
    return {
      status: 'NOT_IN_ORDER',
      lines: lines.map((l) => ({ ...l })),
      counts: currentCounts,
    };
  }

  const totalExpected = matchingIndices.reduce(
    (sum, idx) => sum + sanitizeExpectedQty(lines[idx].expected_qty),
    0
  );

  if (totalExpected <= 0) {
    return {
      status: 'OVER',
      lines: lines.map((l) => ({ ...l })),
      counts: currentCounts,
    };
  }

  const currentItemCount = Number(currentCounts[trimmedId]) || 0;
  const nextItemCount = currentItemCount + 1;

  if (nextItemCount > totalExpected) {
    return {
      status: 'OVER',
      lines: lines.map((l) => ({ ...l })),
      counts: currentCounts,
    };
  }

  const targetIndex = matchingIndices.find(
    (idx) => (Number(lines[idx].good_qty) || 0) < sanitizeExpectedQty(lines[idx].expected_qty)
  );

  if (targetIndex === undefined) {
    return {
      status: 'OVER',
      lines: lines.map((l) => ({ ...l })),
      counts: currentCounts,
    };
  }

  const updatedLines = lines.map((line, idx) => {
    if (idx !== targetIndex) return { ...line };
    return {
      ...line,
      good_qty: (Number(line.good_qty) || 0) + 1,
    };
  });

  currentCounts[trimmedId] = nextItemCount;

  return {
    status: 'OK',
    lines: updatedLines,
    counts: currentCounts,
    matchedIndex: targetIndex,
  };
}

export function findMatchingLineItemId(
  lines: Array<{ item_id: string; barcode?: string }>,
  code: string
): string | null {
  if (!code || typeof code !== 'string' || !Array.isArray(lines)) return null;
  const trimmed = code.trim();
  if (!trimmed) return null;
  const match = lines.find(
    (l) => l.barcode === trimmed || l.item_id === trimmed
  );
  return match ? match.item_id : null;
}
