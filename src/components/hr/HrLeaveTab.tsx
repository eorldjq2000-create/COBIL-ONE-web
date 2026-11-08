'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import { leaveSchema } from '@/hooks/hr/hrSchemas';
import { LeavePolicyPanel } from './LeavePolicyPanel';
import LeaveSummaryCards from './LeaveSummaryCards';
import { HrLeaveFormModal } from './HrLeaveFormModal';

interface HrLeaveTabProps {
  leaves: any[]; leaveMonth: string; setLeaveMonth: (month: string) => void;
  branchFilter: string; setBranchFilter: (branch: string) => void; uniqueBranches: string[]; visibleBranches: string[];
  effectiveBranchFilter: string[] | null; expandedBranches: Record<string, boolean>;
  toggleBranch: (branch: string) => void; isDirectorOrAbove: boolean; onRefresh?: () => void | Promise<void>;
}
export function HrLeaveTab(props: HrLeaveTabProps) {
  const { t } = useLanguage();
  const query = useHrRows('leave-requests', leaveSchema);
  const employees = useHrRows('employees', employeeSchema);
  const mutation = useV2Mutation('leave-requests', query.context);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const transition = async (id: string, to: string) => {
    setFailed(false);
    const item = query.data?.find(item => item.id === id);
    try {
      if (!item || !query.context.enabled) throw new Error('휴가를 선택하세요.');
      await mutation.mutate({ from: item.status, to }, { id, action: 'transition' });
      await query.refetch();
      await props.onRefresh?.();
    } catch { setFailed(true); }
  };
  return <section className="space-y-4">
    <h2>{t('휴가 신청 내역')}</h2>
    <LeavePolicyPanel /><LeaveSummaryCards />
    <button type="button" onClick={() => setOpen(true)} className="min-h-[44px] px-3 border rounded">{t('휴가 신청')}</button>
    <label>{t('조회 연월')}<input type="month" value={props.leaveMonth} onChange={event => props.setLeaveMonth(event.target.value)} /></label>
    {(query.error || employees.error || failed) && <p role="alert">{t('휴가 처리에 실패했습니다. 현재 상태를 확인하세요.')}</p>}
    <ul>{query.data?.filter(item => item.starts_on.startsWith(props.leaveMonth)).map(item => <li key={item.id} className="p-3 border-b">
      {employees.data?.find(employee => employee.id === item.employee_id)?.name ?? t('직원 정보 없음')}
      {' · '}{item.starts_on} ~ {item.ends_on} · {item.units}{t('단위')} · {item.status}
      {(item.status === 'DRAFT' ? ['SUBMITTED'] : item.status === 'SUBMITTED' && props.isDirectorOrAbove ? ['APPROVED', 'REJECTED'] : [])
        .map(to => <button type="button" key={to} disabled={mutation.loading} className="min-h-[44px] px-3 border rounded"
          onClick={() => void transition(item.id, to)}>{to === 'SUBMITTED' ? t('제출') : to === 'APPROVED' ? t('승인') : t('반려')}</button>)}
    </li>)}</ul>
    <HrLeaveFormModal isOpen={open} onClose={() => setOpen(false)} onSubmit={() => { void query.refetch(); }} />
  </section>;
}
