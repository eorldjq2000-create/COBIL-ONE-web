import type { ResourceDef } from '../types';
import { billingResources } from './subscription_ai_portal_billing';
import { payResources } from './subscription_ai_portal_pay';
import { aiResources } from './subscription_ai_portal_ai';
import { portalResources, pgr8R4PortalResources } from './subscription_ai_portal_portal';
import { ediResources } from './subscription_ai_portal_edi';

export const subscriptionaiportalResources: ResourceDef[] = [
  ...billingResources,
  ...payResources,
  ...aiResources,
  ...portalResources,
  ...ediResources,
];

export const pgr8R4Resources: ResourceDef[] = [
  ...pgr8R4PortalResources,
];
