import type {
  LandedCostAllocationMethod,
  ImportCostItem,
  ImportLineItem,
} from '@/lib/trade/imports/types';
import type { ShipmentView, ShipmentRecord } from '../tradeV2.schemas';

export type ImportShipment = ShipmentView;
export type ImportShipmentStatus = ShipmentRecord['status'];
export type { LandedCostAllocationMethod, ImportCostItem, ImportLineItem };

export const formatKrw = (val: number | string): string => {
  const numeric = typeof val === 'number' ? val : Number.parseInt(String(val), 10);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  const formatted = new Intl.NumberFormat('ko-KR').format(Math.round(safe));
  return `${formatted} 원`;
};

export const formatForeign = (val: number, currency = 'USD'): string => {
  const safe = Number.isFinite(val) ? val : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `${currency} ${formatted}`;
};

export const formatNumber = (val: number): string => {
  const safe = Number.isFinite(val) ? val : 0;
  return new Intl.NumberFormat('ko-KR').format(safe);
};
export type ImportTabKey = 'po' | 'shipment' | 'customs' | 'landed' | 'settle';
