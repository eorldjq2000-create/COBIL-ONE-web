import type { ResourceDef } from '../types';
import { stockResources } from './inventory_logistics_stock';
import { ledgerResources } from './inventory_logistics_ledger';
import { logisticsResources } from './inventory_logistics_logistics';
import { parcelResources } from './inventory_logistics_parcel';
import { subcontractResources } from './inventory_logistics_subcontract';

// PGR3-3: 도메인 지도 7(재고)·8(물류)·12(외주) 절의 26개 테이블 등록.
// index.ts 의 import 는 마지막 통합 계약이 모은다(이 파일은 등록 정보만 낸다).
export const inventorylogisticsResources: ResourceDef[] = [
  ...stockResources,
  ...ledgerResources,
  ...logisticsResources,
  ...parcelResources,
  ...subcontractResources,
];
