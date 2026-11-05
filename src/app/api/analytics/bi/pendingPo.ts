export async function getPendingPurchaseOrderQtyMap(
  companyRef: any
): Promise<Map<string, number>> {
  const pendingPoMap = new Map<string, number>();
  try {
    const poCol = companyRef.collection('PurchaseOrders');
    const poSnap = await poCol.limit(500).get();
    for (const poDoc of poSnap?.docs || []) {
      const poData = (typeof poDoc.data === 'function' ? poDoc.data() : poDoc.data) || {};
      const st = String(poData.status || '').toUpperCase();
      if (st === 'RECEIVED' || st === 'COMPLETED' || st === 'CANCELLED') continue;

      let poItems: Array<{ key: string; pending: number }> = [];
      try {
        if (poDoc.ref && typeof poDoc.ref.collection === 'function') {
          const subSnap = await poDoc.ref.collection('Items').get();
          if (subSnap && !subSnap.empty) {
            subSnap.forEach((it: any) => {
              const idata = typeof it.data === 'function' ? it.data() : it.data || {};
              const k = idata.item_id || idata.itemId || it.id || idata.item_name || '';
              const ord = Number(idata.order_qty ?? idata.orderQuantity ?? idata.quantity ?? idata.qty ?? 0);
              const rec = Number(idata.received_qty ?? idata.receivedQuantity ?? 0);
              if (k && ord > rec) poItems.push({ key: String(k), pending: ord - rec });
            });
          }
        }
      } catch { /* empty */ }

      if (poItems.length === 0 && Array.isArray(poData.items)) {
        poData.items.forEach((it: any) => {
          const k = it.item_id || it.itemId || it.id || it.item_name || it.product_id || '';
          const ord = Number(it.order_qty ?? it.orderQuantity ?? it.quantity ?? it.qty ?? 0);
          const rec = Number(it.received_qty ?? it.receivedQuantity ?? 0);
          if (k && ord > rec) poItems.push({ key: String(k), pending: ord - rec });
        });
      }

      for (const item of poItems) {
        pendingPoMap.set(item.key, (pendingPoMap.get(item.key) || 0) + item.pending);
      }
    }
  } catch { /* empty */ }
  return pendingPoMap;
}
