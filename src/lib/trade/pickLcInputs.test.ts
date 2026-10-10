import { describe, it, expect } from 'vitest';
import {
  pickDefaultInputs,
  resolveRefs,
  collectBlNumbers,
  docRefsOf,
  LcInputDoc,
} from './pickLcInputs';

describe('pickLcInputs', () => {
  const makeCandidate = (
    id: string,
    doc_type: 'BL' | 'INVOICE' | 'PACKING',
    confirmed_at: number | null = 1000,
    rev = 1,
    fields: Record<string, any> = {}
  ): LcInputDoc => ({
    id,
    rev,
    doc_type,
    fields,
    confirmed_at,
  });

  describe('pickDefaultInputs', () => {
    it('picks newest doc per type, excludes self id and self doc_type, breaks ties with id asc', () => {
      const self = { id: 'self_bl', doc_type: 'BL' as const };
      const candidates: LcInputDoc[] = [
        makeCandidate('self_bl', 'BL', 9999), // self id -> excluded
        makeCandidate('other_bl', 'BL', 8888), // same type -> excluded
        makeCandidate('inv_old', 'INVOICE', 1000),
        makeCandidate('inv_new', 'INVOICE', 2000),
        makeCandidate('pkg_b', 'PACKING', 1500),
        makeCandidate('pkg_a', 'PACKING', 1500), // tie with pkg_b, 'pkg_a' < 'pkg_b'
      ];

      const res = pickDefaultInputs(self, candidates);
      expect(res).toHaveLength(2);
      expect(res[0].id).toBe('inv_new');
      expect(res[1].id).toBe('pkg_a');
    });

    it('returns empty array when candidates is empty', () => {
      const self = { id: 'bl1', doc_type: 'BL' as const };
      expect(pickDefaultInputs(self, [])).toEqual([]);
    });

    it('treats null confirmed_at as oldest', () => {
      const self = { id: 'self_bl', doc_type: 'BL' as const };
      const candidates: LcInputDoc[] = [
        makeCandidate('inv_null', 'INVOICE', null),
        makeCandidate('inv_timed', 'INVOICE', 100),
      ];

      const res = pickDefaultInputs(self, candidates);
      expect(res[0].id).toBe('inv_timed');
    });
  });

  describe('resolveRefs', () => {
    const self = { id: 'self_bl', doc_type: 'BL' as const };
    const candidates: LcInputDoc[] = [
      makeCandidate('inv_1', 'INVOICE', 1000, 2),
      makeCandidate('pkg_1', 'PACKING', 1000, 3),
      makeCandidate('bl_2', 'BL', 1000, 1),
    ];

    it('resolves valid refs matching rev and sorts by BL -> INVOICE -> PACKING', () => {
      const res = resolveRefs(self, candidates, [
        { id: 'pkg_1', rev: 3 },
        { id: 'inv_1', rev: 2 },
      ]);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.docs.map((d) => d.id)).toEqual(['inv_1', 'pkg_1']);
      }
    });

    it('allows omitting rev in ref', () => {
      const res = resolveRefs(self, candidates, [{ id: 'inv_1' }]);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.docs[0].id).toBe('inv_1');
      }
    });

    it('returns MISSING when id does not exist in candidates', () => {
      const res = resolveRefs(self, candidates, [{ id: 'missing_id' }]);
      expect(res).toEqual({ ok: false, reason: 'MISSING' });
    });

    it('returns REV when rev does not match', () => {
      const res = resolveRefs(self, candidates, [{ id: 'inv_1', rev: 99 }]);
      expect(res).toEqual({ ok: false, reason: 'REV' });
    });

    it('returns SELF when self id is referenced', () => {
      const res = resolveRefs(self, candidates, [{ id: 'self_bl' }]);
      expect(res).toEqual({ ok: false, reason: 'SELF' });
    });

    it('returns DUP_TYPE when candidate has same type as self', () => {
      const res = resolveRefs(self, candidates, [{ id: 'bl_2' }]);
      expect(res).toEqual({ ok: false, reason: 'DUP_TYPE' });
    });

    it('returns DUP_TYPE when multiple refs have the same doc_type', () => {
      const moreCandidates = [
        ...candidates,
        makeCandidate('inv_2', 'INVOICE', 2000, 1),
      ];
      const res = resolveRefs(self, moreCandidates, [
        { id: 'inv_1' },
        { id: 'inv_2' },
      ]);
      expect(res).toEqual({ ok: false, reason: 'DUP_TYPE' });
    });

    it('returns DUP_TYPE when duplicate ids are given in refs', () => {
      const res = resolveRefs(self, candidates, [{ id: 'inv_1' }, { id: 'inv_1' }]);
      expect(res).toEqual({ ok: false, reason: 'DUP_TYPE' });
    });

    it('returns ok with empty docs array when refs is empty', () => {
      const res = resolveRefs(self, candidates, []);
      expect(res).toEqual({ ok: true, docs: [] });
    });
  });

  describe('collectBlNumbers', () => {
    it('collects bl_numbers from self and candidates, deduplicates and sorts', () => {
      const self = {
        id: 'bl_1',
        doc_type: 'BL' as const,
        fields: { bl_number: { value: 'BL_Z' } },
      };
      const candidates: LcInputDoc[] = [
        makeCandidate('bl_2', 'BL', 1000, 1, { bl_number: { value: 'BL_A' } }),
        makeCandidate('bl_3', 'BL', 1000, 1, { bl_number: { value: 'BL_Z' } }), // duplicate
        makeCandidate('inv_1', 'INVOICE', 1000, 1, { bl_number: { value: 'IGNORE_INV' } }),
      ];

      const res = collectBlNumbers(self, candidates);
      expect(res).toEqual(['BL_A', 'BL_Z']);
    });

    it('excludes non-string, null, or blank bl_number values', () => {
      const self = {
        id: 'bl_1',
        doc_type: 'BL' as const,
        fields: { bl_number: { value: '   ' } },
      };
      const candidates: LcInputDoc[] = [
        makeCandidate('bl_2', 'BL', 1000, 1, { bl_number: { value: 12345 } }),
        makeCandidate('bl_3', 'BL', 1000, 1, { bl_number: { value: null } }),
        makeCandidate('bl_4', 'BL', 1000, 1, { bl_number: { value: 'BL_VALID' } }),
      ];

      const res = collectBlNumbers(self, candidates);
      expect(res).toEqual(['BL_VALID']);
    });

    it('when self is INVOICE, collects bl_numbers only from BL candidates', () => {
      const self = {
        id: 'inv_1',
        doc_type: 'INVOICE' as const,
        fields: { bl_number: { value: 'SHOULD_NOT_PICK' } },
      };
      const candidates: LcInputDoc[] = [
        makeCandidate('bl_1', 'BL', 1000, 1, { bl_number: { value: 'BL_FROM_CAND' } }),
      ];

      const res = collectBlNumbers(self, candidates);
      expect(res).toEqual(['BL_FROM_CAND']);
    });
  });

  describe('docRefsOf', () => {
    it('maps LcInputDoc array to docRefs schema', () => {
      const docs: LcInputDoc[] = [
        makeCandidate('d1', 'BL', 100, 1),
        makeCandidate('d2', 'INVOICE', 200, 5),
      ];
      expect(docRefsOf(docs)).toEqual([
        { id: 'd1', rev: 1, doc_type: 'BL' },
        { id: 'd2', rev: 5, doc_type: 'INVOICE' },
      ]);
    });
  });
});
