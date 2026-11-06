import type { ResourceDef } from '../types';
import { salesBaseResources } from './sales_purchase_sales';
import { salesOrderResources } from './sales_purchase_sales_orders';
import { purchaseBaseResources } from './sales_purchase_purchase';
import { purchaseOrderResources } from './sales_purchase_purchase_orders';
import { tradeResources } from './sales_purchase_trade';

// PGR3-2: 영업(5절)·구매(6절)·무역(19절) 25개 테이블. index.ts 연결은 통합 계약이 한다.
export const salespurchaseResources: ResourceDef[] = [
  ...salesBaseResources,
  ...salesOrderResources,
  ...purchaseBaseResources,
  ...purchaseOrderResources,
  ...tradeResources,
];
