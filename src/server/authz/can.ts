import { grantActionCovers } from '@/lib/authz/actionMatches';

export type ScopeType = 'COMPANY' | 'BRANCH' | 'ORG' | 'SELF';

export interface PermissionGrant {
  id?: string;
  company_id: string;
  member_id: string;
  role_grade_id?: string | null;
  action: string;
  resource_type: string;
  scope_type: ScopeType;
  scope_id?: string | null;
  valid_from: Date | string | number;
  valid_to?: Date | string | number | null;
  cancelled_at?: Date | string | number | null;
}

export interface ActorContext {
  id: string;
  companyId: string;
  branchId?: string | null;
  orgUnitId?: string | null;
  grants?: PermissionGrant[];
}

export interface ResourceContext {
  type: string;
  companyId: string;
  branchId?: string | null;
  orgUnitId?: string | null;
  ownerId?: string | null;
}

function toTimestamp(val: Date | string | number | null | undefined): number | null {
  if (!val) return null;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  const parsed = new Date(val).getTime();
  return isNaN(parsed) ? null : parsed;
}

export function can(
  actor: ActorContext,
  action: string,
  resource: ResourceContext,
  providedGrants?: PermissionGrant[]
): boolean {
  if (!actor || !resource || !action) {
    return false;
  }

  // Cross-tenant protection: resource company must match actor company
  if (resource.companyId !== actor.companyId) {
    return false;
  }

  const grants = providedGrants || actor.grants || [];
  if (!grants.length) {
    return false;
  }

  const now = Date.now();

  for (const grant of grants) {
    // Must belong to the same company & member
    if (grant.company_id !== actor.companyId || grant.member_id !== actor.id) {
      continue;
    }

    // Cancelled check
    if (grant.cancelled_at) {
      continue;
    }

    // Validity time window
    const validFrom = toTimestamp(grant.valid_from);
    if (validFrom !== null && validFrom > now) {
      continue;
    }
    const validTo = toTimestamp(grant.valid_to);
    if (validTo !== null && validTo <= now) {
      continue;
    }

    // Action matching follows DB app.can (src/lib/authz/actionMatches.ts)
    const actionMatch = grantActionCovers(grant.action, action);
    const resourceMatch =
      grant.resource_type === '*' ||
      grant.resource_type.toLowerCase() === resource.type.toLowerCase();

    if (!actionMatch || !resourceMatch) {
      continue;
    }

    // Scope check
    switch (grant.scope_type) {
      case 'COMPANY':
        return true;
      case 'BRANCH':
        if (resource.branchId && grant.scope_id && grant.scope_id === resource.branchId) {
          return true;
        }
        break;
      case 'ORG':
        if (resource.orgUnitId && grant.scope_id && grant.scope_id === resource.orgUnitId) {
          return true;
        }
        break;
      case 'SELF':
        if (resource.ownerId && resource.ownerId === actor.id) {
          return true;
        }
        break;
      default:
        break;
    }
  }

  return false;
}
