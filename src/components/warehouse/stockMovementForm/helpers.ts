export function validateStockMovement(
  itemId: string,
  locationId: string,
  quantity: string
): { isValid: boolean; numQty: number } {
  const numQty = Number(quantity);
  const isValid = Boolean(
    itemId &&
    locationId &&
    Number.isFinite(numQty) &&
    numQty > 0
  );
  return { isValid, numQty };
}

export function resolveMovementIdempotencyKey(
  inputSig: string,
  currentKey: string | null,
  lastInputSig: string | null
): { key: string; isReused: boolean } {
  if (currentKey && lastInputSig === inputSig) {
    return { key: currentKey, isReused: true };
  }
  return { key: crypto.randomUUID(), isReused: false };
}

export function buildMovementPayload(
  mode: 'RECEIPT' | 'ISSUE',
  itemId: string,
  locationId: string,
  numQty: number
) {
  const isReceipt = mode === 'RECEIPT';
  return {
    item_id: itemId,
    [isReceipt ? 'to_location_id' : 'from_location_id']: locationId,
    quantity: numQty,
    movement_type: isReceipt ? 'RECEIPT' : 'ISSUE',
  };
}
