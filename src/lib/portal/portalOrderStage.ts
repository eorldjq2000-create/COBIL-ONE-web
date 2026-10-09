export type PortalOrderStage =
  | 'RECEIVED'
  | 'APPROVED'
  | 'PARTIAL'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'REJECTED'
  | 'CANCELED'
  | 'UNKNOWN';

export interface PortalOrderStageInput {
  status?: string | null;
  [key: string]: unknown;
}

export interface PortalShipmentStageInput {
  status?: string | null;
  [key: string]: unknown;
}

export function portalOrderStage(
  order: PortalOrderStageInput | null | undefined,
  shipments?: PortalShipmentStageInput[] | null
): PortalOrderStage {
  const status = order?.status;
  if (!status) return 'UNKNOWN';

  switch (status) {
    case 'PENDING':
    case 'PENDING_PRICE_APPROVAL':
      return 'RECEIVED';
    case 'APPROVED':
      return 'APPROVED';
    case 'PARTIAL_SHIPPED':
      return 'PARTIAL';
    case 'SHIPPED': {
      const list = shipments || [];
      if (list.length > 0 && list.every(s => s && s.status === 'DELIVERED')) {
        return 'DELIVERED';
      }
      return 'SHIPPED';
    }
    case 'DELIVERED':
      return 'DELIVERED';
    case 'REJECTED':
      return 'REJECTED';
    case 'CANCELED':
    case 'CANCELLED':
      return 'CANCELED';
    default:
      return 'UNKNOWN';
  }
}
