import {
  registerResources,
  getResource as registryGetResource,
  clearRegistry,
  getAllResources,
} from './registry';
import { bankbudgetpayrollResources } from './domains/bank_budget_payroll';
import { groupwareserviceResources } from './domains/groupware_service';
import { hrapprovalResources } from './domains/hr_approval';
import { inventorylogisticsResources } from './domains/inventory_logistics';
import { masterResources } from './domains/master';
import { master2Resources } from './domains/master2';
import { productionplanningResources } from './domains/production_planning';
import { qualityfinanceResources } from './domains/quality_finance';
import { salespurchaseResources } from './domains/sales_purchase';
import { subscriptionaiportalResources, pgr8R4Resources } from './domains/subscription_ai_portal';
import type { ResourceDef } from './types';

const defaultResources: ResourceDef[] = [
  ...bankbudgetpayrollResources,
  ...groupwareserviceResources,
  ...hrapprovalResources,
  ...inventorylogisticsResources,
  ...masterResources,
  ...master2Resources,
  ...productionplanningResources,
  ...qualityfinanceResources,
  ...salespurchaseResources,
  ...subscriptionaiportalResources,
  ...pgr8R4Resources,
];

export function initDefaultResources(): void {
  registerResources(defaultResources);
}

initDefaultResources();

export function getResource(name: string): ResourceDef | null {
  initDefaultResources();
  return registryGetResource(name);
}

export { registerResources, clearRegistry, getAllResources };
export { departmentsResource } from './domains/hr_approval_hr1';
export type { ResourceDef };
