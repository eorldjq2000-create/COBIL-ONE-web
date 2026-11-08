'use client';

import { useState } from 'react';
import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import { policySchema } from '@/hooks/hr/hrSchemas';

interface HrLeaveFormModalProps {
  isOpen: boolean; onClose: () => void; onSubmit: (data: any) => void;
  leaveForm?: any; setLeaveForm?: React.Dispatch<React.SetStateAction<any>>;
}
const inputSchema = z.object({ employee_id: z.uuid(), leave_policy_id: z.uuid(),
  starts_on: z.iso.date(), ends_on: z.iso.date(),
  units: z.string().regex(/^\d{1,6}(\.\d{1,4})?$/).refine(value => Number(value) > 0) }).strict()
  .refine(value => value.ends_on >= value.starts_on);

export function HrLeaveFormModal({ isOpen, onClose, onSubmit }: HrLeaveFormModalProps) {
  const { t } = useLanguage();
  const employees = useHrRows('employees', employeeSchema, {}, isOpen);
  const policies = useHrRows('leave-policies', policySchema, {}, isOpen);
  const mutation = useV2Mutation('leave-requests', employees.context);
  const [policyId, setPolicyId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [units, setUnits] = useState('');
  const [failed, setFailed] = useState(false);
  if (!isOpen) return null;
  const employee = employees.data?.find(item => item.member_id === employees.memberId);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFailed(false);
    try {
      if (!employee || !employees.context.enabled) throw new Error('직원 정보를 확인하세요.');
      await mutation.mutate(inputSchema.parse({ employee_id: employee.id, leave_policy_id: policyId,
        starts_on: start, ends_on: end, units }));
      onSubmit({ employee_id: employee.id, leave_policy_id: policyId, starts_on: start, ends_on: end, units });
      onClose();
    } catch { setFailed(true); }
  };
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={t('휴가 초안 작성')}
    className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
    <form onSubmit={submit} className="bg-white dark:bg-neutral-900 p-6 rounded-xl grid gap-3 max-w-md">
      <h2>{t('휴가 초안 작성')}</h2>
      <p>{t('사유·시간별 자동 차감은 준비 중입니다.')}</p>
      {(failed || employees.error || policies.error) && <p role="alert">{t('휴가 저장에 실패했습니다. 입력과 직원 연결 정보를 확인하세요.')}</p>}
      <label>{t('휴가 정책')}<select required value={policyId} onChange={event => setPolicyId(event.target.value)}>
        <option value="">{t('선택하세요')}</option>
        {policies.data?.map(policy => <option key={policy.id} value={policy.id}>{policy.name}</option>)}
      </select></label>
      <label>{t('시작일')}<input required type="date" value={start} onChange={event => setStart(event.target.value)} /></label>
      <label>{t('종료일')}<input required type="date" min={start} value={end} onChange={event => setEnd(event.target.value)} /></label>
      <label>{t('사용 단위 (정책 기준)')}<input required type="number" min="0.0001" step="0.0001" value={units} onChange={event => setUnits(event.target.value)} /></label>
      <button type="submit" disabled={mutation.loading || !employee || !policyId || !start || !end || !units.trim()} className="min-h-[44px] border rounded">{t('초안 저장')}</button>
      <button type="button" onClick={onClose} className="min-h-[44px] border rounded">{t('닫기')}</button>
    </form>
  </div></ModalPortal>;
}
