export interface HeldLotItem {
  id: string;
  hold_id: string;
  lot_id: string;
  lot_number: string;
  item: { itemName?: string; [key: string]: any } | null;
  hold_number: string | null;
  hold_qty: number;
  reason: string;
  ncr_id: string | null;
  status: string;
  created_by_name: string | null;
  created_at: string | null;
}

export async function listHeldLots(adminDb: any, company_code: string): Promise<HeldLotItem[]> {
  const lotsRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('InventoryLots');

  const lotsSnap = await lotsRef
    .where('hold_qty', '>', 0)
    .limit(100)
    .get();

  if (!lotsSnap || lotsSnap.empty) {
    return [];
  }

  const holdPromises = lotsSnap.docs.map(async (lotDoc: any) => {
    const lotId = lotDoc.id;
    const lotData = lotDoc.data() || {};
    const holdsSnap = await lotDoc.ref
      .collection('holds')
      .where('status', '==', 'HELD')
      .get();

    if (!holdsSnap || holdsSnap.empty) {
      return [];
    }

    return holdsSnap.docs.map((holdDoc: any): HeldLotItem => {
      const holdData = holdDoc.data() || {};
      return {
        id: holdDoc.id,
        hold_id: holdDoc.id,
        lot_id: lotId,
        lot_number: lotData.lot_number ?? lotId,
        item: lotData.item_name ? { itemName: lotData.item_name } : (lotData.item ?? null),
        hold_number: holdData.hold_number ?? null,
        hold_qty: holdData.hold_qty ?? 0,
        reason: holdData.reason ?? '',
        ncr_id: holdData.ncr_id ?? null,
        status: holdData.status ?? 'HELD',
        created_by_name: holdData.created_by_name ?? null,
        created_at: holdData.created_at ?? null,
      };
    });
  });

  const nestedItems = await Promise.all(holdPromises);
  const items = nestedItems.flat();

  items.sort((a, b) => {
    const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
    const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
    return timeB - timeA;
  });

  return items;
}
