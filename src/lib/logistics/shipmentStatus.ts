export function getShipmentStatus(doc: any): string {
  if (doc && typeof doc.status === 'string' && doc.status.trim().length > 0) {
    return doc.status.trim();
  }
  if (doc && Array.isArray(doc.status_history) && doc.status_history.length > 0) {
    const last = doc.status_history[doc.status_history.length - 1];
    if (last && typeof last.status === 'string' && last.status.trim().length > 0) {
      return last.status.trim();
    }
  }
  return 'READY';
}

export function getCarrier(doc: any): string {
  if (!doc) return '';
  return doc.carrier_name ?? doc.carrier ?? '';
}

export function getTracking(doc: any): string {
  if (!doc) return '';
  return doc.tracking_number ?? doc.invoice_no ?? '';
}

export function getOrderNo(doc: any): string {
  if (!doc) return '';
  return doc.sales_order_no ?? doc.order_number ?? '';
}

export function canTransition(from: string, to: string): boolean {
  if (from === 'READY') {
    return ['SHIPPED', 'PARTIAL_SHIPPED', 'CANCELED'].includes(to);
  }
  if (from === 'SHIPPED' || from === 'PARTIAL_SHIPPED') {
    return to === 'DELIVERED';
  }
  return false;
}
