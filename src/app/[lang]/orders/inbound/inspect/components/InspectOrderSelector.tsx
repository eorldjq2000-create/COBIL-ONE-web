import { useLanguage } from '@/contexts/LanguageContext';

export interface PurchaseOrder {
  id: string;
  document_no: string;
  supplierLabel: string | null;
}

interface Props {
  orders: PurchaseOrder[];
  selectedOrderId: string;
  onOrderChange: (id: string) => void;
}

export default function InspectOrderSelector({ orders, selectedOrderId, onOrderChange }: Props) {
  const { t } = useLanguage();
  return <div className="space-y-2">
    <label htmlFor="inspect-order">{t('구매 발주서(PO) 선택')}</label>
    <select id="inspect-order" value={selectedOrderId} onChange={event => onOrderChange(event.target.value)}
      className="block w-full min-h-[44px] border rounded-lg px-3">
      <option value="">{t('검수 대상 발주서를 선택하세요')}</option>
      {orders.map(order => <option key={order.id} value={order.id}>
        {order.document_no} · {order.supplierLabel ?? t('공급처 정보 확인 필요')}
      </option>)}
    </select>
  </div>;
}
