'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useYearEnd } from '@/hooks/hr/useYearEnd';
import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import HrPending from '@/components/hr/HrPending';

export default function YearEndContent() {
  const { t } = useLanguage();
  const hr = useYearEnd();
  const employees = useHrRows('employees', employeeSchema);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleRun = async () => {
    setActionError(null);
    try {
      await hr.runSettlement();
    } catch {
      setActionError(t('연말정산 처리에 실패했습니다.'));
    }
  };

  return <main className="p-6 space-y-4">
    <h1>{t('연말정산 목록')}</h1>
    <HrPending title={t("연말정산 공제 및 신고")} actions={['공제 저장', '정산 확정', '지급명세서 내보내기']} />
    <div className="flex items-center gap-3">
      <label>{t('정산 연도')}<input type="number" value={hr.year} onChange={event => hr.setYear(Number(event.target.value))} /></label>
      <button type="button" disabled={hr.running || hr.isLoading} onClick={handleRun} className="min-h-[44px] px-4 border rounded font-medium">
        {hr.running ? t('정산 실행 중...') : t('연말정산 실행')}
      </button>
    </div>
    {(hr.error || employees.error || actionError) && <p role="alert">{actionError ?? t('연말정산 목록을 불러오지 못했습니다.')}</p>}
    {hr.isLoading && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{hr.settlements.map(item => <li key={item.id} className="p-3 border-b">
      {employees.data?.find(employee => employee.id === item.employee_id)?.name ?? t('직원 정보 없음')}
      {' · '}{item.tax_year} · {item.status} · {item.settlement_amount_krw === null ? t('미계산') : `${item.settlement_amount_krw}${t('원')}`}
    </li>)}</ul>
  </main>;
}
