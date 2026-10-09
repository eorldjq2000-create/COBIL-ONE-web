import { describe, it, expect } from 'vitest';
import {
  batchDisplayNo,
  summarizeInProgress,
  filterBatches,
  chipsForEvent,
  chunkIds,
  type FilingBatchItem,
  type EventMark,
} from './filingBatch.logic';

describe('filingBatch.logic', () => {
  it('batchDisplayNo converts UTC 15:30 to next KST day with uppercase 4-char id', () => {
    // 2026-10-10 15:30 UTC is 2026-10-11 00:30 KST
    const batch = {
      id: 'a1b2c3d4-test',
      created_at: '2026-10-10T15:30:00.000Z',
    };
    const displayNo = batchDisplayNo(batch);
    expect(displayNo).toBe('F-20261011-A1B2');
  });

  it('summarizeInProgress correctly tallies draft and generated batches', () => {
    const items: FilingBatchItem[] = [
      { id: '1', kind: 'ACQ', agency: 'COMWEL', row_count: 1, error_count: 0, status: 'DRAFT', created_at: '2026-10-10T00:00:00Z' },
      { id: '2', kind: 'LOSE', agency: 'NPS', row_count: 2, error_count: 0, status: 'DRAFT', created_at: '2026-10-10T01:00:00Z' },
      { id: '3', kind: 'WAGE_TOTAL', agency: 'NHIS', row_count: 3, error_count: 0, status: 'GENERATED', created_at: '2026-10-10T02:00:00Z' },
      { id: '4', kind: 'ACQ', agency: 'COMWEL', row_count: 4, error_count: 0, status: 'FILED', created_at: '2026-10-10T03:00:00Z' },
      { id: '5', kind: 'LOSE', agency: 'COMWEL', row_count: 5, error_count: 0, status: 'DISCARDED', created_at: '2026-10-10T04:00:00Z' },
    ];
    const summary = summarizeInProgress(items);
    expect(summary).toEqual({ draft: 2, generated: 1 });
  });

  it('filterBatches filters and sorts batches by created_at descending', () => {
    const items: FilingBatchItem[] = [
      { id: '1', kind: 'ACQ', agency: 'COMWEL', row_count: 1, error_count: 0, status: 'DRAFT', created_at: '2026-10-10T01:00:00Z' },
      { id: '2', kind: 'LOSE', agency: 'NPS', row_count: 1, error_count: 0, status: 'GENERATED', created_at: '2026-10-10T05:00:00Z' },
      { id: '3', kind: 'WAGE_TOTAL', agency: 'NHIS', row_count: 1, error_count: 0, status: 'FILED', created_at: '2026-10-10T03:00:00Z' },
      { id: '4', kind: 'DAILY_WORK', agency: 'COMWEL', row_count: 1, error_count: 0, status: 'DISCARDED', created_at: '2026-10-10T02:00:00Z' },
    ];

    const inProgress = filterBatches(items, 'IN_PROGRESS');
    expect(inProgress.map((b) => b.id)).toEqual(['2', '1']);

    const filed = filterBatches(items, 'FILED');
    expect(filed.map((b) => b.id)).toEqual(['3']);

    const discarded = filterBatches(items, 'DISCARDED');
    expect(discarded.map((b) => b.id)).toEqual(['4']);
  });

  it('chipsForEvent always outputs 3 agencies with priority RETURNED > OPEN > FILED and excludes NTS', () => {
    const marks: EventMark[] = [
      { event_id: 'ev-1', agency: 'COMWEL', state: 'OPEN', batch_id: 'b-1' },
      { event_id: 'ev-1', agency: 'COMWEL', state: 'RETURNED', batch_id: 'b-2' },
      { event_id: 'ev-1', agency: 'NPS', state: 'FILED', batch_id: 'b-3' },
      { event_id: 'ev-1', agency: 'NPS', state: 'OPEN', batch_id: 'b-4' },
      { event_id: 'ev-1', agency: 'NHIS', state: 'FILED', batch_id: 'b-5' },
      { event_id: 'ev-1', agency: 'NTS', state: 'OPEN', batch_id: 'b-6' }, // Should be excluded
      { event_id: 'ev-2', agency: 'COMWEL', state: 'FILED', batch_id: 'b-7' },
    ];

    const chips = chipsForEvent('ev-1', marks);
    expect(chips).toHaveLength(3);
    expect(chips.map((c) => c.agency)).toEqual(['COMWEL', 'NPS', 'NHIS']);

    // COMWEL has RETURNED & OPEN -> RETURNED wins
    expect(chips[0]).toEqual({ agency: 'COMWEL', state: 'RETURNED', batch_id: 'b-2' });
    // NPS has OPEN & FILED -> OPEN wins
    expect(chips[1]).toEqual({ agency: 'NPS', state: 'OPEN', batch_id: 'b-4' });
    // NHIS has FILED
    expect(chips[2]).toEqual({ agency: 'NHIS', state: 'FILED', batch_id: 'b-5' });

    // ev-3 with no marks has state: null for all 3
    const emptyChips = chipsForEvent('ev-3', marks);
    expect(emptyChips).toEqual([
      { agency: 'COMWEL', state: null },
      { agency: 'NPS', state: null },
      { agency: 'NHIS', state: null },
    ]);
  });

  it('chunkIds splits array into chunks of specified size', () => {
    const ids = Array.from({ length: 250 }, (_, i) => `id-${i}`);
    const chunks = chunkIds(ids, 100);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(100);
    expect(chunks[2]).toHaveLength(50);

    expect(chunkIds([], 100)).toEqual([]);
    expect(chunkIds(['a', 'b'], 100)).toEqual([['a', 'b']]);
  });
});
