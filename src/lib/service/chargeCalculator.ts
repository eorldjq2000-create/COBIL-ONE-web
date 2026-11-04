export interface ServiceChargeItem {
  qty: number;
  unit_price: number;
}

export interface ServiceChargeResult {
  partsAmount: number;
  laborAmount: number;
  supplyAmount: number;
  vatAmount: number;
  totalAmount: number;
}

export function calculateServiceCharge(
  parts: ServiceChargeItem[],
  laborMinutes: number,
  laborRatePerHour: number
): ServiceChargeResult {
  const partsAmount = parts.reduce((sum, item) => {
    const q = Math.max(0, Math.floor(Number(item.qty) || 0));
    const p = Math.max(0, Math.floor(Number(item.unit_price) || 0));
    return sum + q * p;
  }, 0);

  const safeMinutes = Math.max(0, Math.floor(Number(laborMinutes) || 0));
  const safeRate = Math.max(0, Math.floor(Number(laborRatePerHour) || 0));
  const laborAmount = Math.floor((safeMinutes / 60) * safeRate);

  const supplyAmount = partsAmount + laborAmount;
  const vatAmount = Math.floor(supplyAmount * 0.1);
  const totalAmount = supplyAmount + vatAmount;

  return {
    partsAmount,
    laborAmount,
    supplyAmount,
    vatAmount,
    totalAmount,
  };
}
