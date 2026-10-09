import { describe, it, expect, beforeEach } from 'vitest';
import { createFirestoreSim, FirestoreMergeSim } from './testing/firestoreMergeSim';
import {
  usageMonthlyRef,
  buildMonthlyReserveUpdates,
  buildMonthlyRefundUpdates,
  writeUsageExtras,
} from './usageMonthly';

describe('usageMonthly nested writes with FirestoreMergeSim', () => {
  let sim: FirestoreMergeSim;
  const cc = 'CORP_NESTED';
  const month = '202610';

  beforeEach(() => {
    sim = createFirestoreSim();
  });

  it('simulator self-test: literal dot keys on set vs path resolution on update (proves old flaw)', () => {
    const ref = usageMonthlyRef(sim, cc, month);

    // Old flawed behavior: set with merge: true preserves dot in key literally
    sim.set(ref, { 'waybill_issue.count': 1 }, { merge: true });
    const docAfterSet = sim.get(ref).data()!;
    expect(docAfterSet['waybill_issue.count']).toBe(1);
    expect(docAfterSet.waybill_issue).toBeUndefined();

    // In contrast, update() resolves dots into nested path
    sim.update(ref, { 'waybill_issue.count': 2 });
    const docAfterUpdate = sim.get(ref).data()!;
    expect(docAfterUpdate.waybill_issue.count).toBe(2);
    expect(docAfterUpdate['waybill_issue.count']).toBe(1);
  });

  it('reserving twice from 99/100 included accumulates nested counts with 0 top-level dot keys', () => {
    const ref = usageMonthlyRef(sim, cc, month);

    // Initial state: 99 included units already used
    sim.set(ref, { waybill_issue: { included_used: 99, included_at_month: 100 } }, { merge: true });

    // First reserve: 1 included unit
    const u1 = buildMonthlyReserveUpdates(
      'waybill_issue',
      { mode: 'INCLUDED', units: 1, includedUnits: 1, chargedUnits: 0, coins: 0, includedAtMonth: 100 },
      100
    );
    sim.set(ref, u1, { merge: true });

    // Second reserve: 1 charged unit (coins: 5)
    const u2 = buildMonthlyReserveUpdates(
      'waybill_issue',
      { mode: 'COIN', units: 1, includedUnits: 0, chargedUnits: 1, coins: 5, includedAtMonth: 100 },
      100
    );
    sim.set(ref, u2, { merge: true });

    const doc = sim.get(ref).data()!;
    expect(doc.waybill_issue.included_used).toBe(100);
    expect(doc.waybill_issue.count).toBe(2);
    expect(doc.waybill_issue.charged_units).toBe(1);
    expect(doc.waybill_issue.coins).toBe(5);

    // Verify 0 top-level dot keys
    const dotKeys = Object.keys(doc).filter((k) => k.includes('.'));
    expect(dotKeys).toHaveLength(0);
    expect(doc['waybill_issue.count']).toBeUndefined();
  });

  it('refund decrements nested usage values correctly', () => {
    const ref = usageMonthlyRef(sim, cc, month);

    // Seed state with reserves
    sim.set(
      ref,
      { waybill_issue: { count: 2, included_used: 100, charged_units: 1, coins: 5 } },
      { merge: true }
    );

    const refUpdates = buildMonthlyRefundUpdates('waybill_issue', 1, 0, 1, 5);
    sim.set(ref, refUpdates, { merge: true });

    const doc = sim.get(ref).data()!;
    expect(doc.waybill_issue.refunded).toBe(1);
    expect(doc.waybill_issue.charged_units).toBe(0);
    expect(doc.waybill_issue.coins).toBe(0);
    expect(doc.waybill_issue.included_used).toBe(100);
    expect(doc.waybill_issue.count).toBe(2);
  });

  it('writeUsageExtras nests extras without overwriting existing feature fields', () => {
    const ref = usageMonthlyRef(sim, cc, month);

    sim.set(ref, { waybill_issue: { count: 2, included_used: 100 } }, { merge: true });

    writeUsageExtras(
      sim,
      sim,
      { cc, feature: 'waybill_issue', month },
      { succeeded: 3, failed: 1 }
    );

    const doc = sim.get(ref).data()!;
    expect(doc.waybill_issue.succeeded).toBe(3);
    expect(doc.waybill_issue.failed).toBe(1);
    expect(doc.waybill_issue.count).toBe(2);
    expect(doc.waybill_issue.included_used).toBe(100);
  });

  it('two features (waybill_issue and tax_invoice) in same month do not overwrite each other', () => {
    const ref = usageMonthlyRef(sim, cc, month);

    const uWaybill = buildMonthlyReserveUpdates('waybill_issue', {
      mode: 'COIN',
      units: 3,
      includedUnits: 0,
      chargedUnits: 3,
      coins: 15,
      includedAtMonth: 0,
    });
    sim.set(ref, uWaybill, { merge: true });

    const uTax = buildMonthlyReserveUpdates('tax_invoice', {
      mode: 'INCLUDED',
      units: 4,
      includedUnits: 4,
      chargedUnits: 0,
      coins: 0,
      includedAtMonth: 50,
    });
    sim.set(ref, uTax, { merge: true });

    const doc = sim.get(ref).data()!;
    expect(doc.waybill_issue.count).toBe(3);
    expect(doc.waybill_issue.coins).toBe(15);
    expect(doc.tax_invoice.count).toBe(4);
    expect(doc.tax_invoice.included_used).toBe(4);
  });

  it('records included_at_month only on the first reserve', () => {
    const ref = usageMonthlyRef(sim, cc, month);

    const u1 = buildMonthlyReserveUpdates(
      'waybill_issue',
      { mode: 'INCLUDED', units: 1, includedUnits: 1, chargedUnits: 0, coins: 0, includedAtMonth: 100 },
      undefined
    );
    expect(u1.waybill_issue.included_at_month).toBe(100);
    sim.set(ref, u1, { merge: true });
    expect(sim.get(ref).data()!.waybill_issue.included_at_month).toBe(100);

    const u2 = buildMonthlyReserveUpdates(
      'waybill_issue',
      { mode: 'INCLUDED', units: 1, includedUnits: 1, chargedUnits: 0, coins: 0, includedAtMonth: 200 },
      100
    );
    expect(u2.waybill_issue.included_at_month).toBeUndefined();
    sim.set(ref, u2, { merge: true });
    expect(sim.get(ref).data()!.waybill_issue.included_at_month).toBe(100);
  });
});
