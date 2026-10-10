export function maskClientLabel(clientId: unknown): string {
  if (typeof clientId === 'string' && clientId.length >= 8) {
    return `거래처 ●●●(…${clientId.slice(-4)})`;
  }
  return '거래처 ●●●';
}

export function maskClientForViewer<T extends { client_id?: unknown; client_name?: unknown }>(
  canViewSales: boolean,
  row: T
): T {
  const copy: any = { ...row };
  if (canViewSales) {
    return copy as T;
  }
  delete copy.client_id;
  copy.client_name = maskClientLabel(row.client_id);
  return copy as T;
}
