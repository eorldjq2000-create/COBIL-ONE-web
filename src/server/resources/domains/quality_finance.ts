import type { ResourceDef } from '../types';
import { qualityResources } from './quality_finance_quality';
import { qualityClaimResources } from './quality_finance_claims';
import { accountingResources } from './quality_finance_accounts';
import { journalResources } from './quality_finance_journals';
import { taxResources } from './quality_finance_tax';

export const qualityfinanceResources: ResourceDef[] = [
  ...qualityResources,
  ...qualityClaimResources,
  ...accountingResources,
  ...journalResources,
  ...taxResources,
];
