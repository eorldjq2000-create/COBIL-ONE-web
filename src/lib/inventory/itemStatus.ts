export function calculateItemStatus(quantity: number, safetyStock: number): "정상" | "부족" | "품절" {
  if (quantity <= 0) return "품절";
  if (quantity < safetyStock) return "부족";
  return "정상";
}
