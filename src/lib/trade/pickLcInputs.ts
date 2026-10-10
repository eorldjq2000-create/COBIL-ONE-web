import { ReviewDocType } from '@/lib/trade/tradeReviewRules';

export interface LcInputDoc {
  id: string;
  rev: number;
  doc_type: ReviewDocType;
  fields: Record<string, any>;
  confirmed_at: number | null;
}

const TYPE_ORDER: Record<ReviewDocType, number> = {
  BL: 0,
  INVOICE: 1,
  PACKING: 2,
};

export function pickDefaultInputs(
  self: { id: string; doc_type: ReviewDocType },
  candidates: LcInputDoc[]
): LcInputDoc[] {
  const remainingTypes: ReviewDocType[] = (['BL', 'INVOICE', 'PACKING'] as ReviewDocType[]).filter(
    (t) => t !== self.doc_type
  );

  const picked: LcInputDoc[] = [];

  for (const t of remainingTypes) {
    const matching = candidates.filter(
      (c) => c.id !== self.id && c.doc_type === t
    );
    if (matching.length === 0) continue;

    matching.sort((a, b) => {
      const aTime = typeof a.confirmed_at === 'number' ? a.confirmed_at : -Infinity;
      const bTime = typeof b.confirmed_at === 'number' ? b.confirmed_at : -Infinity;
      if (bTime !== aTime) {
        return bTime - aTime;
      }
      return a.id.localeCompare(b.id);
    });

    picked.push(matching[0]);
  }

  return picked.sort((a, b) => TYPE_ORDER[a.doc_type] - TYPE_ORDER[b.doc_type]);
}

export function resolveRefs(
  self: { id: string; doc_type: ReviewDocType },
  candidates: LcInputDoc[],
  refs: { id: string; rev?: number }[]
): { ok: true; docs: LcInputDoc[] } | { ok: false; reason: 'MISSING' | 'REV' | 'DUP_TYPE' | 'SELF' } {
  if (refs.length === 0) {
    return { ok: true, docs: [] };
  }

  const seenIds = new Set<string>();
  const seenTypes = new Set<ReviewDocType>();
  const matchedDocs: LcInputDoc[] = [];

  for (const ref of refs) {
    if (ref.id === self.id) {
      return { ok: false, reason: 'SELF' };
    }
    if (seenIds.has(ref.id)) {
      return { ok: false, reason: 'DUP_TYPE' };
    }
    seenIds.add(ref.id);

    const match = candidates.find((c) => c.id === ref.id);
    if (!match) {
      return { ok: false, reason: 'MISSING' };
    }

    if (typeof ref.rev === 'number' && match.rev !== ref.rev) {
      return { ok: false, reason: 'REV' };
    }

    if (match.doc_type === self.doc_type) {
      return { ok: false, reason: 'DUP_TYPE' };
    }

    if (seenTypes.has(match.doc_type)) {
      return { ok: false, reason: 'DUP_TYPE' };
    }
    seenTypes.add(match.doc_type);

    matchedDocs.push(match);
  }

  matchedDocs.sort((a, b) => TYPE_ORDER[a.doc_type] - TYPE_ORDER[b.doc_type]);
  return { ok: true, docs: matchedDocs };
}

export function collectBlNumbers(
  self: { id: string; doc_type: ReviewDocType; fields: Record<string, any> },
  candidates: LcInputDoc[]
): string[] {
  const blNumberSet = new Set<string>();

  if (self.doc_type === 'BL') {
    const val = self.fields?.bl_number?.value;
    if (typeof val === 'string' && val.trim() !== '') {
      blNumberSet.add(val.trim());
    }
  }

  for (const c of candidates) {
    if (c.doc_type === 'BL') {
      const val = c.fields?.bl_number?.value;
      if (typeof val === 'string' && val.trim() !== '') {
        blNumberSet.add(val.trim());
      }
    }
  }

  return Array.from(blNumberSet).sort();
}

export function docRefsOf(
  docs: LcInputDoc[]
): { id: string; rev: number; doc_type: ReviewDocType }[] {
  return docs.map((d) => ({
    id: d.id,
    rev: d.rev,
    doc_type: d.doc_type,
  }));
}
