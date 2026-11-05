export function buildSerialValidationItems(requestedItems: any[], userLines: any[]) {
  return requestedItems.map((it: any) => {
    const match = Array.isArray(userLines)
      ? userLines.find((sl: any, slIdx: number) => {
          const lk = String(sl.item_key ?? '').trim();
          return (
            (lk && (lk === String(it.matchedIdx) || lk === String(it.item_id) || lk === String(it.inventory_item_id) || lk === String(slIdx))) ||
            (sl.item_id && (sl.item_id === it.item_id || sl.item_id === it.inventory_item_id)) ||
            (sl.itemId && (sl.itemId === it.item_id || sl.itemId === it.inventory_item_id))
          );
        })
      : null;
    const serials = match
      ? (Array.isArray(match.serials) ? match.serials : (Array.isArray(match.serial_numbers) ? match.serial_numbers : []))
      : (Array.isArray(it.serials) ? it.serials : []);
    return {
      inventory_item_id: it.inventory_item_id,
      item_id: it.item_id,
      qty: it.qty,
      serials,
    };
  });
}
