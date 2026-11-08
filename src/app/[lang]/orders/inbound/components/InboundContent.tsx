'use client';

import Big from 'big.js';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useInventoryV2Scope } from '@/hooks/inventory/useInventoryV2Scope';
import { useInventoryV2List } from '@/hooks/inventory/useInventoryV2List';
import { balanceSchema, itemSchema, purchaseOrderSchema, receiptSchema } from '@/hooks/inventory/inventoryV2.schemas';

export default function InboundContent() {
  const { t } = useLanguage();
  const statusLabels = new Map([
    ["PENDING_QC", t("PENDING_QC")],
    ["ACCEPTED", t("ACCEPTED")],
    ["REJECTED", t("REJECTED")],
    ["CANCELLED", t("CANCELLED")],
  ]);
  const router = useLocalizedRouter();
  const scope = useInventoryV2Scope();
  const receipts = useInventoryV2List('goods-receipts', receiptSchema, scope);
  const orders = useInventoryV2List('purchase-orders', purchaseOrderSchema, scope);
  const items = useInventoryV2List('items', itemSchema, scope);
  const balances = useInventoryV2List('stock-balances', balanceSchema, scope);
  const realtimeError = useV2Realtime(scope.context.companyId,
    ['goods_receipt', 'purchase_order', 'item', 'stock_balance'], () =>
      Promise.all([receipts.refetch(), orders.refetch(), items.refetch(), balances.refetch()]));

  if (scope.loading) return <p role="status">{t('불러오는 중...')}</p>;
  if (scope.error) return <p role="alert">{t('회사·지점 연결 정보를 확인하세요.')}</p>;
  const stockReady = items.data !== null && balances.data !== null && !items.error && !balances.error;
  const stock = stockReady ? items.data!.map(item => {
    const rows = balances.data!.filter(row => row.item_id === item.id);
    const quantity = rows.length ? rows.reduce((sum, row) => sum.plus(row.on_hand), new Big(0)) : null;
    const warning = quantity !== null && item.safety_stock_qty != null
      ? quantity.lt(item.safety_stock_qty) : null;
    return { ...item, quantity, warning };
  }) : [];

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap justify-between gap-4 items-center">
        <h2 className="text-2xl font-bold">{t('지점 입고 및 검수 현황')}</h2>
        <button type="button" onClick={() => router.push('/orders/inbound/inspect')}
          className="min-h-[44px] px-4 rounded-xl bg-indigo-600 text-white">{t('검수 내역 조회')}</button>
      </div>
      {realtimeError && <p role="alert">{t('실시간 연결 실패: 새로고침하여 확인하세요.')}</p>}
      <section className="border rounded-2xl p-5 space-y-4">
        <h3 className="font-bold">{t('입고 검수 로그')}</h3>
        {receipts.loading || orders.loading ? <p role="status">{t('불러오는 중...')}</p>
          : receipts.error || orders.error ? <p role="alert">{t('입고 내역을 불러오지 못했습니다.')}</p>
          : <>
            <p>{t('조회된 입고 건수')}: {receipts.data?.length}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr>
                  <th scope="col">{t('입고 번호')}</th><th scope="col">{t('발주서 번호')}</th>
                  <th scope="col">{t('입고 일자')}</th><th scope="col">{t('상태')}</th>
                </tr></thead>
                <tbody>{receipts.data?.map(row => <tr key={row.id}>
                  <td className="py-3">{row.document_no}</td>
                  <td>{orders.data?.find(order => order.id === row.purchase_order_id)?.document_no
                    ?? t('발주서 정보 확인 필요')}</td>
                  <td>{row.received_on}</td><td>{statusLabels.get(row.status) ?? t('상태 확인 필요')}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {receipts.data?.length === 0 && <p>{t('입고 검수 로그가 없습니다.')}</p>}
          </>}
      </section>
      <section className="border rounded-2xl p-5 space-y-4">
        <h3 className="font-bold">{t('창고 재고')}</h3>
        {items.loading || balances.loading ? <p role="status">{t('불러오는 중...')}</p>
          : !stockReady ? <p role="alert">{t('재고 현황을 불러오지 못했습니다.')}</p>
          : <>
            <p>{t('안전재고 확보 품목')}: {stock.filter(row => row.warning === false).length}
              {' / '}{t('안전재고 미달 품목')}: {stock.filter(row => row.warning === true).length}</p>
            <ul className="grid gap-3 sm:grid-cols-2">
              {stock.map(row => <li key={row.id} className="border rounded-xl p-3">
                <strong>{row.name}</strong> <span>{row.sku}</span>
                <p>{t('전산 재고 수량')}: {row.quantity?.toFixed() ?? t('재고 정보 없음')}</p>
                <p>{t('안전재고')}: {row.safety_stock_qty ?? t('미설정')}</p>
                {row.warning === true && <p className="text-rose-600">{t('보충 요망')}</p>}
              </li>)}
            </ul>
            {stock.length === 0 && <p>{t('등록된 품목이 없습니다.')}</p>}
          </>}
      </section>
    </div>
  );
}
