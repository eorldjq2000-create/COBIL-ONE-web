import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch, filterByScope, applyBranchesParam } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { computeStopWeight, filterUnassigned, summarizeItems } from '@/lib/dispatch/dispatchPlan.logic';
import { toKstDateString } from '@/lib/kst';

export interface DispatchBoardActor {
  uid: string;
  userData: any;
}

export interface GetDispatchBoardParams {
  date?: string | null;
  branches?: string | null;
}

export async function getDispatchBoard(
  db: Firestore | any,
  cc: string,
  params: GetDispatchBoardParams,
  actor: DispatchBoardActor
) {
  let targetDate = params.date;
  if (targetDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      throw Object.assign(new Error('날짜 형식이 올바르지 않습니다 (YYYY-MM-DD).'), { status: 400 });
    }
  } else {
    targetDate = toKstDateString();
  }

  const switchOn = await readBranchSwitch(db, cc);
  let scope = branchScope(actor.userData, switchOn);
  scope = applyBranchesParam(scope, params.branches);

  const canWrite =
    actor.userData?.role === 'master' ||
    actor.userData?.role === 'admin' ||
    (await checkWritePermission(actor.uid, cc, 'canManageWarehouse', db));

  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const shipSnap = await db
    .collection('Companies')
    .doc(cc)
    .collection('Shipments')
    .where('status', 'in', ['READY', 'SHIPPED', 'PARTIAL_SHIPPED'])
    .where('created_at', '>=', thirtyDaysAgo)
    .orderBy('created_at', 'desc')
    .limit(500)
    .get();

  const rawShipments: any[] = shipSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  const scopedShipments: any[] = filterByScope(rawShipments, scope);
  const unassignedRaw: any[] = filterUnassigned(scopedShipments);

  const sheetsSnap = await db
    .collection('Companies')
    .doc(cc)
    .collection('DispatchSheets')
    .where('date', '==', targetDate)
    .get();

  const allSheets = sheetsSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  const scopedSheets = filterByScope(
    allSheets.filter((s: any) => s.status !== 'CANCELED'),
    scope
  );

  const vSnap = await db.collection('Companies').doc(cc).collection('Vehicles').get();
  const allVehicles = vSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  const scopedVehicles = filterByScope(allVehicles, scope).filter((v: any) => v.is_active !== false);

  const itemRefsMap = new Map<string, any>();
  for (const s of unassignedRaw) {
    const whId = s.warehouse_id || s.warehouseId;
    for (const it of s.items || []) {
      const itId = it.item_id || it.itemId;
      if (whId && itId) {
        const key = `${whId}:${itId}`;
        if (!itemRefsMap.has(key)) {
          itemRefsMap.set(
            key,
            db.collection('Companies').doc(cc).collection('Lists').doc(whId).collection('Items').doc(itId)
          );
        }
      }
    }
  }

  const itemDocsMap = new Map<string, { unit_weight_kg?: number | null }>();
  const itemRefs = Array.from(itemRefsMap.values());
  if (itemRefs.length > 0) {
    const snaps = await db.getAll(...itemRefs);
    snaps.forEach((snap: any) => {
      if (snap && snap.exists) {
        const data = snap.data() || {};
        itemDocsMap.set(snap.id, { unit_weight_kg: data.unit_weight_kg });
      }
    });
  }

  const clientIds = Array.from(new Set(unassignedRaw.map((s: any) => s.client_id).filter(Boolean)));
  const clientAddrMap = new Map<string, any>();
  if (clientIds.length > 0) {
    const addrRefs = clientIds.map((cid: string) =>
      db.collection('Companies').doc(cc).collection('ClientDeliveryAddresses').doc(cid)
    );
    const addrSnaps = await db.getAll(...addrRefs);
    addrSnaps.forEach((snap: any) => {
      if (snap && snap.exists) {
        clientAddrMap.set(snap.id, snap.data());
      }
    });
  }

  const unassigned = unassignedRaw.map((s: any) => {
    const { weight_kg, unknown_count } = computeStopWeight(s.items, itemDocsMap);
    const lastAddr = s.client_id ? clientAddrMap.get(s.client_id) : undefined;
    return {
      shipment_id: s.id,
      shipment_no: s.shipment_no || s.id,
      client_id: s.client_id || '',
      client_name: s.client_name || '',
      status: s.status,
      items_summary: s.items_summary || summarizeItems(s.items),
      weight_kg,
      weight_unknown_count: unknown_count,
      ...(lastAddr
        ? {
            last_address: {
              address: lastAddr.address || '',
              address_detail: lastAddr.address_detail ?? null,
              lat: lastAddr.lat ?? null,
              lng: lastAddr.lng ?? null,
              receiver_phone: lastAddr.receiver_phone ?? null,
            },
          }
        : {}),
    };
  });

  return {
    unassigned,
    sheets: scopedSheets,
    vehicles: scopedVehicles,
    canWrite,
  };
}
