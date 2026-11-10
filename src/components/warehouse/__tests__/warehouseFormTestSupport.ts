import { jsonResponse } from '@/lib/v2/__tests__/fixtures';

export const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';

export const mockItems = [
  { id: 'item-uuid-1', sku: 'ITEM-01', name: '자재 A', base_uom_id: 'uom-1', tracking_type: 'NONE' as const },
];

export const mockLocations = [
  { id: 'loc-uuid-1', warehouse_id: 'wh-1', code: 'LOC-A', name: '위치 A', location_type: 'INTERNAL' as const },
];

export const mockBranchTransferLocations = [
  { id: 'loc-uuid-A', warehouse_id: 'wh-1', code: 'LOC-A', name: '출발 위치 A', location_type: 'INTERNAL' as const },
  { id: 'loc-uuid-B', warehouse_id: 'wh-2', code: 'LOC-B', name: '도착 위치 B', location_type: 'INTERNAL' as const },
];

export function handleAuthMe(url: string) {
  if (url.includes('/api/v2/me')) {
    return jsonResponse({
      memberships: [{ companyId: TEST_COMPANY_ID, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
    });
  }
  return null;
}
