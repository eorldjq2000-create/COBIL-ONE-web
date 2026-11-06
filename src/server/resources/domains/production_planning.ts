import type { ResourceDef } from '../types';
import { productionResources } from './production_planning_prod';
import { productionOrderResources } from './production_planning_order';
import { planningResources } from './production_planning_mrp';
import { equipmentResources } from './production_planning_equip';

// PGR3-4: 도메인 지도 9·11·13절 테이블 25개. index.ts 에는 마지막 통합 계약이 import 한다.
export const productionplanningResources: ResourceDef[] = [
  ...productionResources,
  ...productionOrderResources,
  ...planningResources,
  ...equipmentResources,
];
