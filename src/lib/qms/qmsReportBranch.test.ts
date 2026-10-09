import { describe, it, expect } from 'vitest';
import { filterReportDocs } from './qmsReportBranch';

describe('filterReportDocs', () => {
  it('returns all docs with unrecorded 0 when scope is ALL', () => {
    const docs = [
      { id: '1', branch_uid: 'BR-A' },
      { id: '2' },
      { id: '3', branch_uid: null },
      { id: '4', branch_uid: 'BR-B' },
    ];
    const result = filterReportDocs(docs, 'ALL');
    expect(result.kept).toHaveLength(4);
    expect(result.unrecorded).toBe(0);
    expect(result.kept.map((d) => d.id)).toEqual(['1', '2', '3', '4']);
  });

  it('keeps only matching branches and counts unrecorded docs when scope is array', () => {
    const docs = [
      { id: '1', branch_uid: 'BR-A' },
      { id: '2' }, // unrecorded
      { id: '3', branch_uid: null }, // unrecorded
      { id: '4', branch_uid: '' }, // unrecorded
      { id: '5', branch_uid: '   ' }, // unrecorded
      { id: '6', branch_uid: 'BR-B' }, // other branch (excluded)
      { id: '7', branch_uid: 'BR-A' },
      { id: '8', branch_uid: 'BR-C' },
    ];

    const result = filterReportDocs(docs, ['BR-A', 'BR-C']);
    expect(result.kept.map((d) => d.id)).toEqual(['1', '7', '8']);
    expect(result.unrecorded).toBe(4);
  });

  it('returns empty kept and counts unrecorded when scope is empty array', () => {
    const docs = [
      { id: '1', branch_uid: 'BR-A' },
      { id: '2' },
      { id: '3', branch_uid: null },
    ];
    const result = filterReportDocs(docs, []);
    expect(result.kept).toEqual([]);
    expect(result.unrecorded).toBe(2);
  });

  it('handles empty docs array gracefully', () => {
    const resultAll = filterReportDocs([], 'ALL');
    expect(resultAll.kept).toEqual([]);
    expect(resultAll.unrecorded).toBe(0);

    const resultScoped = filterReportDocs([], ['BR-A']);
    expect(resultScoped.kept).toEqual([]);
    expect(resultScoped.unrecorded).toBe(0);
  });

  it('trims whitespace on branch_uid for matching', () => {
    const docs = [
      { id: '1', branch_uid: '  BR-A  ' },
      { id: '2', branch_uid: 'BR-B' },
    ];
    const result = filterReportDocs(docs, ['BR-A']);
    expect(result.kept.map((d) => d.id)).toEqual(['1']);
    expect(result.unrecorded).toBe(0);
  });
});
