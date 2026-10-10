import { parseMonth, sheetDateRange, kstMonthRange } from '@/lib/logistics/freightMonth';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { toEpochMs } from '@/lib/subscription/trialRule';
import { toKstDateString } from '@/lib/kst';

const err = (msg: string, status: number, code?: string) =>
  Object.assign(new Error(msg), { status, code });

function calcDiff(amount: any, billed: any): number | null {
  const hasL = typeof amount === 'number' && Number.isSafeInteger(amount);
  const hasB = typeof billed === 'number' && Number.isSafeInteger(billed);
  return hasL && hasB ? billed - amount : null;
}

export function primaryTracking(shipment: Record<string, any>): string {
  return shipment.tracking_number || shipment.waybills?.[0]?.tracking_number || '';
}

export async function loadMonthCosts(
  db: any,
  cc: string,
  month: string,
  actor: { uid: string; userData: Record<string, any> }
) {
  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);

  const closeSnap = await db.collection('Companies').doc(cc).collection('FreightMonthCloses').doc(month).get();
  const d = closeSnap.data();
  const closed = closeSnap.exists
    ? { closed_at: toEpochMs(d?.closed_at) ?? 0, closed_by: d?.closed_by ?? '', closed_by_name: d?.closed_by_name ?? '' }
    : null;

  const costSnap = await db.collection('Companies').doc(cc).collection('FreightCosts').where('settle_month', '==', month).limit(5000).get();
  const rawCosts = costSnap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
  const costs = filterByScope<Record<string, any>>(rawCosts, scope);

  return { closed, costs, truncated: costSnap.docs.length >= 5000, scope };
}

export async function loadParcelLedger(
  db: any,
  cc: string,
  month: string,
  actor: { uid: string; userData: Record<string, any> }
): Promise<{
  entries: Array<{ shipment_id: string; shipment: Record<string, any>; cost: Record<string, any> | null; tracking: string }>;
  truncated: boolean;
}> {
  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);
  const { start, end } = kstMonthRange(month);

  const shipSnap = await db.collection('Companies').doc(cc).collection('Shipments').where('shipped_at', '>=', start).where('shipped_at', '<', end).orderBy('shipped_at').limit(2000).get();
  const costSnap = await db.collection('Companies').doc(cc).collection('FreightCosts').where('settle_month', '==', month).limit(5000).get();

  const scopedShipments = filterByScope<Record<string, any>>(shipSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })), scope);
  const scopedCosts = filterByScope<Record<string, any>>(costSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })), scope);

  const costMap = new Map<string, any>();
  for (const c of scopedCosts) {
    costMap.set(c.id, c);
    if (c.shipment_id) costMap.set(c.shipment_id, c);
  }

  const entries = scopedShipments
    .filter((s: any) => primaryTracking(s).length > 0)
    .map((shipment: any) => ({
      shipment_id: shipment.id,
      shipment,
      cost: costMap.get(`PARCEL_${shipment.id}`) || costMap.get(shipment.id) || null,
      tracking: primaryTracking(shipment),
    }));

  return { entries, truncated: shipSnap.docs.length >= 2000 || costSnap.docs.length >= 5000 };
}

export async function listFreight(
  db: any,
  cc: string,
  query: { month: unknown; type: unknown },
  actor: { uid: string; userData: Record<string, any> }
) {
  const month = parseMonth(query.month);
  if (!month) throw err('달 형식이 올바르지 않습니다 (YYYY-MM).', 400, 'INVALID_MONTH');
  if (query.type !== 'HIRED' && query.type !== 'OWN' && query.type !== 'PARCEL') {
    throw err('운임 구분이 올바르지 않습니다.', 400, 'INVALID_TYPE');
  }

  const { closed, costs, truncated: costTruncated, scope } = await loadMonthCosts(db, cc, month, actor);

  if (query.type === 'PARCEL') {
    const { entries, truncated: parcelTruncated } = await loadParcelLedger(db, cc, month, actor);
    const rows = entries.map((e) => {
      const shippedEpoch = toEpochMs(e.shipment.shipped_at) ?? 0;
      return {
        id: `PARCEL_${e.shipment_id}`,
        shipment_id: e.shipment_id,
        shipment_no: e.shipment.shipment_no ?? '',
        shipped_date: toKstDateString(new Date(shippedEpoch)),
        client_name: e.shipment.client_name ?? '',
        carrier_name: e.cost?.carrier_name ?? e.shipment.carrier_name ?? '',
        tracking_number: e.tracking,
        amount: typeof e.cost?.amount === 'number' ? e.cost.amount : null,
        billed_amount: typeof e.cost?.billed_amount === 'number' ? e.cost.billed_amount : null,
        diff: calcDiff(e.cost?.amount, e.cost?.billed_amount),
        confirmed: e.cost?.confirmed === true,
        memo: e.cost?.memo ?? '',
        _sortShipped: shippedEpoch,
      };
    });

    rows.sort((a, b) => {
      if (a._sortShipped !== b._sortShipped) return a._sortShipped - b._sortShipped;
      if (a.shipment_no !== b.shipment_no) return a.shipment_no < b.shipment_no ? -1 : 1;
      return a.id < b.id ? -1 : 1;
    });

    return {
      month,
      type: query.type,
      closed,
      rows: rows.map(({ _sortShipped, ...rest }) => rest) as Array<Record<string, any>>,
      truncated: costTruncated || parcelTruncated,
    };
  }

  const filteredCosts = costs.filter((c: any) => c.type === query.type);
  const { from, to } = sheetDateRange(month);

  const sheetSnap = await db.collection('Companies').doc(cc).collection('DispatchSheets').where('date', '>=', from).where('date', '<', to).limit(2000).get();
  const scopedSheets = filterByScope<Record<string, any>>(sheetSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })), scope);
  const sheetMap = new Map<string, any>(scopedSheets.map((s: any) => [s.id, s]));

  const rows = filteredCosts.map((c: any) => {
    const s = sheetMap.get(c.sheet_id);
    return {
      id: c.id,
      sheet_id: c.sheet_id ?? null,
      sheet_no: s?.sheet_no ?? null,
      date: s?.date ?? null,
      plate_no: s?.vehicle_snapshot?.plate_no ?? null,
      vendor_name: c.vendor_name ?? null,
      amount: typeof c.amount === 'number' ? c.amount : null,
      billed_amount: typeof c.billed_amount === 'number' ? c.billed_amount : null,
      diff: calcDiff(c.amount, c.billed_amount),
      confirmed: c.confirmed === true,
      memo: c.memo ?? '',
      stop_total: s ? (s.stops?.length ?? 0) : null,
      stop_done: s ? (s.stops ?? []).filter((st: any) => st.status === 'DONE').length : null,
    };
  });

  rows.sort((a, b) => {
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    if (a.date && b.date && a.date !== b.date) return a.date < b.date ? -1 : 1;
    const noA = a.sheet_no ?? '';
    const noB = b.sheet_no ?? '';
    if (noA !== noB) return noA < noB ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });

  return {
    month,
    type: query.type,
    closed,
    rows: rows as Array<Record<string, any>>,
    truncated: costTruncated || sheetSnap.docs.length >= 2000,
  };
}
