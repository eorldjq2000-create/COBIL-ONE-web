import type {
  ImportShipment,
  ImportShipmentStatus,
  LandedCostAllocationMethod,
  ImportCostItem,
  ImportLineItem,
} from '@/lib/trade/imports/types';

export type {
  ImportShipment,
  ImportShipmentStatus,
  LandedCostAllocationMethod,
  ImportCostItem,
  ImportLineItem,
};

export const formatKrw = (val: number): string => {
  const formatted = new Intl.NumberFormat('ko-KR').format(Math.round(val || 0));
  return `${formatted} 원`;
};

export const formatForeign = (val: number, currency = 'USD'): string => {
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val || 0);
  return `${currency} ${formatted}`;
};

export const formatNumber = (val: number): string => {
  return new Intl.NumberFormat('ko-KR').format(val || 0);
};

export type ImportTabKey = 'po' | 'shipment' | 'customs' | 'landed' | 'settle';
