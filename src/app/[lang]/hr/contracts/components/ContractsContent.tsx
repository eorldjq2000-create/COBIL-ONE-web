'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useEmploymentContracts } from '@/hooks/hr/useEmploymentContracts';
import HrPending from '@/components/hr/HrPending';

export default function ContractsContent() {
  const { t } = useLanguage();
  const hr = useEmploymentContracts();
  const [employeeId, setEmployeeId] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [contractType, setContractType] = useState('');
  const [error, setError] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(false);
    try {
      await hr.createContract({ employee_id: employeeId, starts_on: startsOn,
        ends_on: endsOn === '' ? null : endsOn, contract_type: contractType });
      setContractType('');
    } catch { setError(true); }
  };
  return <main className="p-6 space-y-4">
    <h1>{t('근로계약서 관리')}</h1>
    <HrPending title={t("임금 조건·전자서명")} actions={['서명 요청 발송', '전자서명', '계약서 인쇄']} />
    {(hr.error || error) && <p role="alert">{t('계약서 처리에 실패했습니다. 입력과 권한을 확인하세요.')}</p>}
    {hr.loading ? <p role="status">{t('불러오는 중...')}</p> : <ul>
      {hr.contracts.map(contract => <li key={contract.id} className="p-3 border-b">
        {hr.employees.find(employee => employee.id === contract.employee_id)?.name ?? t('직원 정보 없음')}
        {' · '}{contract.contract_type}{' · '}{contract.starts_on}{' ~ '}{contract.ends_on ?? t('무기계약')}
      </li>)}
    </ul>}
    <form onSubmit={submit} className="grid gap-3 max-w-md">
      <label>{t('직원')}<select aria-label={t('직원')} required value={employeeId} onChange={event => setEmployeeId(event.target.value)}>
        <option value="">{t('선택하세요')}</option>
        {hr.employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
      </select></label>
      <label>{t('계약 유형')}<input required value={contractType} maxLength={100} onChange={event => setContractType(event.target.value)} /></label>
      <label>{t('시작일')}<input type="date" required value={startsOn} onChange={event => setStartsOn(event.target.value)} /></label>
      <label>{t('종료일')}<input type="date" min={startsOn} value={endsOn} onChange={event => setEndsOn(event.target.value)} /></label>
      <button disabled={hr.saving || hr.loading || !employeeId || !contractType.trim() || !startsOn} className="min-h-[44px] border rounded">{t('계약 기본정보 저장')}</button>
    </form>
  </main>;
}
