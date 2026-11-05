import type { RankType } from '@/constants/rankWeight';

export interface ExecuteShipmentOptions {
  company_code: string;
  salesOrderId: string;
  warehouseId: string;
  lines?: any[];
  items?: any[];
  key?: string | null;
  requestHash: string;
  shipmentRef: any;
  salesOrderRef: any;
  shipmentNo: string;
  uid: string;
  userRole?: string;
  userBranch?: string;
  callerRank?: RankType | string;
  userName?: string;
  trackingNumber?: string;
  carrierName?: string;
  memo?: string;
  clientName?: string;
  financeOn?: boolean;
  postingMode?: any;
  existingShipmentRef?: any;
  userData?: any;
  lot?: {
    lines?: any[];
    lot_ack_unassigned?: boolean;
    lot_override_reason?: string;
  };
  serials?: {
    lines?: any[];
    clientId?: string;
    clientName?: string;
  };
}

export interface ExecuteShipmentResult {
  shipmentId: string;
  shipmentNo: string;
  idempotent?: boolean;
  lot_summary?: Array<{ item_id: string; assigned: number; unassigned: number }>;
}
