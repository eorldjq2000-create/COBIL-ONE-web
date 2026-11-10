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

export interface ConfirmLinePayload {
  sales_order_line_id: string;
  quantity: string;
  reservation_id?: string;
  lot_id?: string;
  serial_id?: string;
}

export interface ConfirmShipmentPayload {
  row_version: string;
  lines: ConfirmLinePayload[];
}

export function buildConfirmPayload(
  shipment: any,
  serialsMap?: Record<string, string[]>,
): ConfirmShipmentPayload {
  const rawLines = Array.isArray(shipment?.lines) ? shipment.lines : [];
  const lines: ConfirmLinePayload[] = rawLines.map((line: any) => {
    const key = line.item_key || line.item_id || line.itemId || line.sales_order_line_id || line.id;
    const serialList = serialsMap?.[key];
    const payloadLine: ConfirmLinePayload = {
      sales_order_line_id: String(line.sales_order_line_id || line.order_line_id || line.id || ''),
      quantity: String(line.quantity || line.qty || '1'),
    };
    if (line.reservation_id) payloadLine.reservation_id = line.reservation_id;
    if (line.lot_id) payloadLine.lot_id = line.lot_id;
    if (serialList && serialList.length > 0) {
      payloadLine.serial_id = serialList[0];
    } else if (line.serial_id) {
      payloadLine.serial_id = line.serial_id;
    }
    return payloadLine;
  });

  return {
    row_version: String(shipment?.row_version ?? '1'),
    lines,
  };
}
