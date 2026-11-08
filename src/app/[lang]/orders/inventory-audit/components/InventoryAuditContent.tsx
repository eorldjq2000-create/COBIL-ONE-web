'use client';

import Big from 'big.js';
import { useInventoryAudit } from '@/hooks/useInventoryAudit';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useLanguage } from '@/contexts/LanguageContext';

export default function InventoryAuditContent() {
  const { t } = useLanguage();
  const statusLabels = new Map([
    ["DRAFT", t("DRAFT")],
    ["COUNTING", t("COUNTING")],
    ["APPROVED", t("APPROVED")],
    ["POSTED", t("POSTED")],
    ["CANCELLED", t("CANCELLED")],
  ]);
  const router = useLocalizedRouter();
  const audit = useInventoryAudit();

  return <div className="p-6 max-w-5xl mx-auto space-y-6">
    <button type="button" onClick={() => router.back()} className="min-h-[44px] px-3 border rounded-lg">
      {t('뒤로')}</button>
    <h2 className="text-2xl font-bold">{t('실물 재고 실사')}</h2>
    <p role="status">{t('준비 중: 실사 행 입력·조정 이동 생성·CFO 승인을 처리하는 서버 API가 필요합니다.')}</p>
    <div className="flex flex-wrap gap-3">
      <button type="button" disabled className="min-h-[44px] px-4 border rounded-lg opacity-60">
        {t('실사 전표 상신 준비 중')}</button>
      <button type="button" disabled className="min-h-[44px] px-4 border rounded-lg opacity-60">
        {t('CFO 2차 승인 준비 중')}</button>
    </div>
    {audit.realtimeError && <p role="alert">{t('실시간 연결 실패: 새로고침하여 확인하세요.')}</p>}
    {audit.loading ? <p role="status">{t('불러오는 중...')}</p>
      : audit.error ? <p role="alert">{t('실사 정보를 불러오지 못했습니다.')}</p> : <>
        <section className="border rounded-2xl p-5 space-y-3">
          <label htmlFor="inventory-count">{t('실사 내역 선택')}</label>
          <select id="inventory-count" value={audit.selectedCountId}
            onChange={event => audit.selectCount(event.target.value)}
            className="block w-full min-h-[44px] border rounded-lg px-3">
            <option value="">{t('실사 내역을 선택하세요')}</option>
            {audit.counts.map(count => <option key={count.id} value={count.id}>
              {count.document_no} · {count.count_date} · {audit.warehouses.find(warehouse =>
                warehouse.id === count.warehouse_id)?.name ?? t('창고 정보 확인 필요')} · {statusLabels.get(count.status) ?? t('상태 확인 필요')}
            </option>)}
          </select>
          {audit.counts.length === 0 && <p>{t('실사 내역이 없습니다.')}</p>}
        </section>
        {audit.selectedCountId && <section className="border rounded-2xl p-5 space-y-3 overflow-x-auto">
          <h3 className="font-bold">{t('실사 수량 비교')}</h3>
          <table className="w-full text-left text-sm">
            <thead><tr><th scope="col">{t('품목명')}</th><th scope="col">{t('위치')}</th>
              <th scope="col">{t('전산 재고 수량')}</th><th scope="col">{t('실물 계수 수량')}</th>
              <th scope="col">{t('조정 차이량')}</th></tr></thead>
            <tbody>{audit.lines.map(line => <tr key={line.id}>
              <td className="py-3">{audit.items.find(item => item.id === line.item_id)?.name
                ?? t('품목 정보 확인 필요')}</td>
              <td>{audit.locations.find(location => location.id === line.location_id)?.name
                ?? t('위치 정보 확인 필요')}</td>
              <td>{line.system_quantity}</td><td>{line.counted_quantity ?? t('미계수')}</td>
              <td>{line.counted_quantity === null ? t('미계수')
                : new Big(line.counted_quantity).minus(line.system_quantity).toFixed()}</td>
            </tr>)}</tbody>
          </table>
          {audit.lines.length === 0 && <p>{t('실사 품목 내역이 없습니다.')}</p>}
        </section>}
      </>}
  </div>;
}
