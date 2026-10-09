export function buildNcrRecord(params: {
  docId: string;
  title?: string;
  source?: string;
  item?: any;
  lot?: any;
  affected_qty?: any;
  notes?: string;
  user_name?: string;
  uid: string;
  branchUid?: string;
}) {
  return {
    ncr_number: `NCR-${new Date().toISOString().slice(0, 7).replace('-', '')}-${params.docId.slice(0, 5).toUpperCase()}`,
    title: params.title || '부적합 보고서',
    source: params.source || 'INSPECTION_FAILURE',
    item: params.item || {},
    lot: params.lot || {},
    affected_qty: Number(params.affected_qty || 0),
    disposed_qty_total: 0,
    stage: 'UNDER_REVIEW',
    issuer_name: params.user_name || '품질담당자',
    issuer_id: params.uid,
    notes: params.notes || '',
    created_at: new Date().toISOString(),
    branch_uid: params.branchUid,
  };
}

export function buildReworkWorkOrderData(params: {
  workOrderId: string;
  ncrId: string;
  ncrData: any;
  newQty: number;
  reason?: string;
  company_code: string;
  uid: string;
  user_name?: string;
  branchUid: string;
}) {
  return {
    order_number: `WO-REWORK-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${params.workOrderId.slice(0, 4).toUpperCase()}`,
    order_type: 'REWORK',
    status: 'PENDING',
    ncr_id: params.ncrId,
    ncr_number: params.ncrData.ncr_number || '',
    rework_reason: params.reason || params.ncrData.title || 'NCR 부적합 재작업',
    target_item: params.ncrData.item || {},
    target_lot: params.ncrData.lot || {},
    target_quantity: params.newQty,
    company_code: params.company_code,
    created_by_worker: params.uid,
    created_by_name: params.user_name || '품질부서',
    created_at: new Date().toISOString(),
    emergency_bypass_active: false,
    notes: `QMS NCR 처분결정에 따른 자동 생성 재작업 지시서 (NCR ID: ${params.ncrId})`,
    branch_uid: params.branchUid,
  };
}
