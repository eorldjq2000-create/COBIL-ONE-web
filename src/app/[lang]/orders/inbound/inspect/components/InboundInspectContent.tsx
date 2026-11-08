'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useInventoryV2Scope } from '@/hooks/inventory/useInventoryV2Scope';
import { useInventoryV2List } from '@/hooks/inventory/useInventoryV2List';
import { itemSchema, partySchema, purchaseOrderSchema, purchaseLineSchema,
  receiptSchema, receiptLineSchema, warehouseSchema } from '@/hooks/inventory/inventoryV2.schemas';
import InspectOrderSelector from './InspectOrderSelector';
import InspectItemList from './InspectItemList';

export default function InboundInspectContent() {
  const { t } = useLanguage();
  const statusLabels = new Map([
    ["PENDING_QC", t("PENDING_QC")],
    ["ACCEPTED", t("ACCEPTED")],
    ["REJECTED", t("REJECTED")],
    ["CANCELLED", t("CANCELLED")],
  ]);
  const router = useLocalizedRouter();
  const scope = useInventoryV2Scope();
  const [selection, setSelection] = useState({ scope: scope.key, order: '', receipt: '' });
  const orderId = selection.scope === scope.key ? selection.order : '';
  const receiptId = selection.scope === scope.key ? selection.receipt : '';
  const orders = useInventoryV2List('purchase-orders', purchaseOrderSchema, scope);
  const parties = useInventoryV2List('parties', partySchema, scope);
  const items = useInventoryV2List('items', itemSchema, scope);
  const warehouses = useInventoryV2List('warehouses', warehouseSchema, scope);
  const lines = useInventoryV2List('purchase-order-lines', purchaseLineSchema, scope,
    { purchase_order_id: orderId }, Boolean(orderId));
  const receipts = useInventoryV2List('goods-receipts', receiptSchema, scope,
    { purchase_order_id: orderId }, Boolean(orderId));
  const receiptLines = useInventoryV2List('goods-receipt-lines', receiptLineSchema, scope,
    { goods_receipt_id: receiptId }, Boolean(receiptId));
  const realtimeError = useV2Realtime(scope.context.companyId,
    ['purchase_order', 'purchase_order_line', 'goods_receipt', 'goods_receipt_line', 'item', 'party', 'warehouse'],
    () => Promise.all([orders.refetch(), parties.refetch(), items.refetch(), warehouses.refetch(),
      lines.refetch(), receipts.refetch(), receiptLines.refetch()]));
  const queries = [orders, parties, items, warehouses, lines, receipts, receiptLines];
  const error = scope.error || queries.find(query => query.error)?.error;
  const loading = scope.loading || queries.some(query => query.loading);
  const selectedOrder = orders.data?.find(order => order.id === orderId);

  return <div className="p-6 max-w-4xl mx-auto space-y-5">
    <button type="button" onClick={() => router.back()} className="min-h-[44px] px-3 border rounded-lg">
      {t('뒤로')}</button>
    <h2 className="text-xl font-bold">{t('입고 검수 내역')}</h2>
    <p role="status">{t('준비 중: LOT·창고 용량 검증과 재고 반영을 함께 처리하는 서버 API가 필요합니다.')}</p>
    <button type="button" disabled className="min-h-[44px] px-4 border rounded-lg opacity-60">
      {t('검수 결과 전송 준비 중')}</button>
    {realtimeError && <p role="alert">{t('실시간 연결 실패: 새로고침하여 확인하세요.')}</p>}
    {loading && <p role="status">{t('불러오는 중...')}</p>}
    {error ? <p role="alert">{t('입고 검수 정보를 불러오지 못했습니다.')}</p> : <>
      <InspectOrderSelector orders={(orders.data ?? []).map(order => ({
        id: order.id, document_no: order.document_no,
        supplierLabel: parties.data?.find(party => party.id === order.supplier_id)?.legal_name ?? null,
      }))} selectedOrderId={orderId}
        onOrderChange={id => setSelection({ scope: scope.key, order: id, receipt: '' })} />
      {selectedOrder && <p>{t('발주 창고')}: {warehouses.data?.find(warehouse =>
        warehouse.id === selectedOrder.warehouse_id)?.name ?? t('창고 정보 확인 필요')}</p>}
      {orderId && !lines.loading && <InspectItemList items={(lines.data ?? []).map(line => ({
        id: line.id, name: items.data?.find(item => item.id === line.item_id)?.name ?? null,
        quantity: line.quantity,
      }))} />}
      {orderId && <div className="space-y-2">
        <label htmlFor="inspect-receipt">{t('입고 내역 선택')}</label>
        <select id="inspect-receipt" value={receiptId} onChange={event =>
          setSelection({ scope: scope.key, order: orderId, receipt: event.target.value })}
          className="block w-full min-h-[44px] border rounded-lg px-3">
          <option value="">{t('입고 내역을 선택하세요')}</option>
          {receipts.data?.map(receipt => <option key={receipt.id} value={receipt.id}>
            {receipt.document_no} · {receipt.received_on} · {statusLabels.get(receipt.status) ?? t('상태 확인 필요')}
          </option>)}
        </select>
      </div>}
      {receiptId && !receiptLines.loading && <section className="overflow-x-auto space-y-3">
        <h3 className="font-bold">{t('검수 품목 목록')}</h3>
        <table className="w-full text-left text-sm">
          <thead><tr><th scope="col">{t('품목명')}</th><th scope="col">{t('입고 수량')}</th>
            <th scope="col">{t('합격 수량')}</th><th scope="col">{t('불량 수량')}</th></tr></thead>
          <tbody>{receiptLines.data?.map(line => <tr key={line.id}>
            <td className="py-3">{items.data?.find(item => item.id === line.item_id)?.name
              ?? t('품목 정보 확인 필요')}</td>
            <td>{line.received_quantity}</td><td>{line.accepted_quantity}</td><td>{line.rejected_quantity}</td>
          </tr>)}</tbody>
        </table>
        {receiptLines.data?.length === 0 && <p>{t('검수 품목 내역이 없습니다.')}</p>}
      </section>}
    </>}
  </div>;
}
