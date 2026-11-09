import type { PortalSessionContext } from './types';

export function parsePaginationParams(query: Record<string, any>) {
  const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
  const offset = Math.max(Number(query.offset) || 0, 0);
  return { limit, offset };
}

export function portalPartyScope(session: PortalSessionContext) {
  return {
    companyId: session.companyId,
    partyId: session.partyId,
    principalId: session.principalId,
  };
}
