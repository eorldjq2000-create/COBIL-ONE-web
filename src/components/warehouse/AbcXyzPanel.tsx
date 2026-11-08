'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { ItemRow } from '@/hooks/warehouse/v2Types';
import { WarehouseDataState, WarehousePending } from './WarehouseDataState';

interface AnalysisRow {
  id: string; analysis_date: string; item_id: string; abc_class: string; xyz_class: string;
  sales_revenue_krw: string; cv_score: string | null;
}
export default function AbcXyzPanel() {
  const { t } = useLanguage();
  const analyses = useWarehouseRows<AnalysisRow>('abc-xyz-analyses', 'abc_xyz_analysis');
  const items = useWarehouseRows<ItemRow>('items', 'item');
  const error = analyses.error ?? items.error;
  const loading = analyses.loading || items.loading;
  return <section className="space-y-3">
    <h2 className="text-xl font-bold">{t('ABC-XYZ 분석 결과')}</h2>
    <WarehousePending label="분석 실행·안전재고·재발주점 계산은 준비 중입니다." />
    <WarehouseDataState loading={loading} error={error} retry={() => Promise.all([analyses.refetch(), items.refetch()])} />
    {!loading && !error && <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr>
      {[t('분석일'), t('품목명'), t('ABC'), t('XYZ'), t('매출액'), t('변동계수')].map(label => <th key={label} className="p-2">{label}</th>)}
    </tr></thead><tbody>{analyses.data?.map(row => <tr key={row.id}>
      <td className="p-2">{row.analysis_date}</td><td>{items.data?.find(item => item.id === row.item_id)?.name ?? t('품목 연결 확인 필요')}</td>
      <td>{row.abc_class}</td><td>{row.xyz_class}</td><td>{row.sales_revenue_krw} {t('원')}</td><td>{row.cv_score ?? t('미설정')}</td>
    </tr>)}</tbody></table>{analyses.data?.length === 0 && <p>{t('분석 결과가 없습니다.')}</p>}</div>}
  </section>;
}
