import type { ContractKind } from '@/lib/rental/types';
import { docBranchUid } from '@/lib/branch/docBranch';
import type { AppUserData } from '@/lib/api-auth';

export function getContractCollectionName(kind: ContractKind): string {
  return kind === 'LEASE' ? 'LeaseContracts' : 'RentalContracts';
}

export function extractActorBranchUid(userData?: AppUserData | null): string {
  return docBranchUid({ actor: userData });
}

export function formatContractNo(kind: ContractKind, index: number): string {
  const prefix = kind === 'LEASE' ? 'LS' : 'RT';
  return `${prefix}-${String(index).padStart(4, '0')}`;
}
