import { getShipmentStatus } from '@/lib/logistics/shipmentStatus';

export type RowAction = 'confirm' | 'deliver';

export const LEGACY_READY_NO_LINES_MSG =
  '품목이 없는 옛 출하 지시입니다. 새 출하 지시 화면에서 다시 등록하세요.';

/** 행에 보여줄 상태 전이 버튼. 판단은 여기서만 한다. */
export function getRowActions(shipment: any, canManage: boolean): RowAction[] {
  if (!canManage) return [];
  const status = getShipmentStatus(shipment);
  if (status === 'READY') return ['confirm'];
  if ((status === 'SHIPPED' || status === 'PARTIAL_SHIPPED') && shipment?.return_status !== 'FULL') {
    return ['deliver'];
  }
  return [];
}

export function actionErrorMessage(code: string | undefined, serverError: string | undefined): string {
  if (code === 'LEGACY_READY_NO_LINES') return LEGACY_READY_NO_LINES_MSG;
  return serverError || '처리에 실패했습니다.';
}

export function kpiCounts(shipments: any[]): { ready: number; shipped: number; delivered: number } {
  const counts = { ready: 0, shipped: 0, delivered: 0 };
  for (const s of shipments) {
    const status = getShipmentStatus(s);
    if (status === 'READY') counts.ready++;
    else if (status === 'SHIPPED' || status === 'PARTIAL_SHIPPED') counts.shipped++;
    else if (status === 'DELIVERED') counts.delivered++;
  }
  return counts;
}
