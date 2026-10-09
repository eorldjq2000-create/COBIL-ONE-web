import type { Firestore } from 'firebase-admin/firestore';
import {
  HQ_BRANCH_UID,
  COMMON_BRANCH,
  normalizeBranchValue,
  type BranchUser,
} from './branchScope';
import { isHqBranch } from './isHqBranch';

export class BranchForbiddenError extends Error {
  constructor(message = '다른 지점 문서는 수정할 수 없습니다.') {
    super(message);
    this.name = 'BranchForbiddenError';
  }
}

export const ISOLATED_COLLECTIONS = [
  'Accounts',
  'Approvals',
  'AuditTrailLogs',
  'BOM',
  'Collections',
  'Equipments',
  'Estimates',
  'InboundOrders',
  'Inventory',
  'InventoryAuditDrafts',
  'Inventory_Folders',
  'Inventory_Lists',
  'Inventory_Transactions',
  'JournalEntries',
  'MrpSummaries',
  'OrderRequests',
  'ProductionOrders',
  'Projects',
  'PurchaseOrders',
  'PurchaseRequests',
  'QualityClaims',
  'Returns',
  'SalesOrders',
  'Shipments',
  'TaxInvoices',
  'WorkOrders',
  'clientReceivables',
] as const;

export type IsolatedCollection = (typeof ISOLATED_COLLECTIONS)[number];

export function isIsolatedCollection(name: unknown): boolean {
  if (typeof name !== 'string') return false;
  return (ISOLATED_COLLECTIONS as readonly string[]).includes(name);
}

export function actorBranchUid(
  user?: (BranchUser & { branch_code?: unknown; branch?: unknown }) | unknown
): string {
  if (user === undefined || user === null) return HQ_BRANCH_UID;
  // branch_uid 만 본다 — 지점 이름(branch)을 uid 자리에 찍으면 지점 마스터 ID 와 섞인다(이름→ID 는 BR2 이관이 채움)
  const raw = typeof user === 'object' && user !== null ? (user as any).branch_uid : user;
  const norm = normalizeBranchValue(raw);
  if (!norm || norm === HQ_BRANCH_UID || norm === COMMON_BRANCH || isHqBranch(norm)) {
    return HQ_BRANCH_UID;
  }
  return norm;
}

export async function resolveActorBranchUid(
  db: Firestore | FirebaseFirestore.Firestore,
  cc: string,
  uid?: string | null
): Promise<string> {
  if (!uid) return HQ_BRANCH_UID;
  try {
    const snap = await db.collection('Users').doc(uid).get();
    if (!snap?.exists) return HQ_BRANCH_UID;
    return actorBranchUid(snap.data() as BranchUser);
  } catch {
    return HQ_BRANCH_UID;
  }
}

export function docBranchUid(params: {
  actor?: BranchUser | unknown;
  source?: { branch_uid?: unknown } | null;
  common?: boolean;
}): string {
  if (params.common) {
    return COMMON_BRANCH;
  }
  const normSource = normalizeBranchValue(params.source?.branch_uid);
  if (normSource !== null) {
    return normSource;
  }
  return actorBranchUid(params.actor);
}
