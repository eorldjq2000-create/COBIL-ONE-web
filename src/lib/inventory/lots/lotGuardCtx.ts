/**
 * 트랜잭션 안에서 LOT 가드 컨텍스트를 읽는다.
 * 반드시 트랜잭션 읽기 단계(쓰기 전)에서 호출해야 한다.
 *
 * @param tx Firestore Transaction
 * @param db Firestore instance
 * @param cc 회사 코드 (company_code)
 * @param listId 창고 ID (warehouse_id)
 * @param itemId 창고 품목 ID (inventory_item_id)
 * @returns { lots: 열린 V2 LOT 문서들, truncated: boolean }
 */
export async function readLotGuardCtxInTx(
  tx: any,
  db: any,
  cc: string,
  listId: string,
  itemId: string
): Promise<{ lots: any[]; truncated: boolean }> {
  const collection = db
    .collection('Companies')
    .doc(cc)
    .collection('InventoryLots');

  const query = collection
    .where('warehouse_id', '==', listId)
    .where('inventory_item_id', '==', itemId)
    .where('lot_scheme', '==', 'V2')
    .where('is_open', '==', true)
    .limit(201);

  const snap = await tx.get(query);
  const rawDocs = snap?.docs ?? [];
  const isTruncated = rawDocs.length > 200;
  const docs = rawDocs.slice(0, 200).map((d: any) => ({ id: d.id, ...d.data() }));

  const lots = docs.filter((d: any) => {
    if (d.lot_scheme === 'V2') return d.is_open === true;
    return true; // 옛 LOT
  });

  return { lots, truncated: isTruncated };
}
