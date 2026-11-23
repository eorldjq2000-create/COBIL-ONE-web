'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import { leaveSchema, policySchema } from '@/hooks/hr/hrSchemas';
import { formatDaysAndHours } from '@/hooks/hr/useLeaveBalance';
import { adminLeaveStatusLabel } from '@/lib/hr/leaveDisplay';
import { leaveErrorText } from '@/lib/hr/leaveErrorText';
import { V2Error } from '@/lib/v2/errors';
import { canManageHr } from '@/utils/permissions/clientPermissions';
import { LeavePolicyPanel } from './LeavePolicyPanel';
import LeaveSummaryCards from './LeaveSummaryCards';
import { HrLeaveFormModal } from './HrLeaveFormModal';
import { LeaveCancelApprovedModal } from './leave/LeaveCancelApprovedModal';

interface HrLeaveTabProps {
  leaves: any[]; leaveMonth: string; setLeaveMonth: (month: string) => void;
  branchFilter: string; setBranchFilter: (branch: string) => void; uniqueBranches: string[]; visibleBranches: string[];
  effectiveBranchFilter: string[] | null; expandedBranches: Record<string, boolean>;
  toggleBranch: (branch: string) => void; isDirectorOrAbove: boolean; onRefresh?: () => void | Promise<void>;
}

type SubTab = 'process' | 'staff' | 'settings';

export function HrLeaveTab(props: HrLeaveTabProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [sub, setSub] = useState<SubTab>('process');
  const canSettings = canManageHr(appUser);

  const query = useHrRows('leave-requests', leaveSchema);
  const employees = useHrRows('employees', employeeSchema);
  const policies = useHrRows('leave-policies', policySchema);
  const mutation = useV2Mutation('leave-requests', query.context);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<{ id: string; name: string } | null>(null);

  const empNameOf = (employeeId: string) =>
    employees.data?.find(employee => employee.id === employeeId)?.name ?? t('직원 정보 없음');

  const transition = async (id: string, to: string) => {
    setError(null);
    const item = query.data?.find(row => row.id === id);
    const empName = item ? empNameOf(item.employee_id) : t('직원 정보 없음');
    try {
      if (!item || !query.context.enabled) throw new Error('leave not ready');
      await mutation.mutate({ from: item.status, to }, { id, action: 'transition' });
      if (to === 'APPROVED') toast.success(t('승인했습니다.'));
      else if (to === 'REJECTED') toast.success(t('반려했습니다.'));
    } catch (err) {
      const code = err instanceof V2Error ? err.code : null;
      setError(`${empName}: ${leaveErrorText(t, code)}`);
    } finally {
      await query.refetch();
      await props.onRefresh?.();
    }
  };

  const first = `${props.leaveMonth}-01`;
  const last = `${props.leaveMonth}-31`;
  const rows = (query.data ?? []).filter(item => item.starts_on <= last && item.ends_on >= first);
  const readErr = query.error ?? employees.error;
  const alertText = error ?? (readErr ? leaveErrorText(t, readErr instanceof V2Error ? readErr.code : null) : null);

  return (
    <section className="space-y-4">
      <h2>{t('휴가 신청 내역')}</h2>
      <div role="tablist" className="flex gap-2 border-b pb-2">
        <button type="button" role="tab" aria-selected={sub === 'process'} onClick={() => setSub('process')} className="min-h-[44px] px-3 border rounded">
          {t('신청 처리')}
        </button>
        <button type="button" role="tab" aria-selected={sub === 'staff'} onClick={() => setSub('staff')} className="min-h-[44px] px-3 border rounded">
          {t('직원별 연차')}
        </button>
        {canSettings && (
          <button type="button" role="tab" aria-selected={sub === 'settings'} onClick={() => setSub('settings')} className="min-h-[44px] px-3 border rounded">
            {t('연차 설정')}
          </button>
        )}
      </div>

      {sub === 'staff' && <LeaveSummaryCards />}
      {sub === 'settings' && canSettings && <LeavePolicyPanel />}
      {sub === 'process' && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => setOpen(true)} className="min-h-[44px] px-3 border rounded">{t('휴가 신청')}</button>
            <label className="flex items-center gap-2">
              {t('조회 연월')}
              <input type="month" value={props.leaveMonth} onChange={event => props.setLeaveMonth(event.target.value)} />
            </label>
          </div>
          {alertText && <p role="alert" className="text-sm text-red-600">{alertText}</p>}
          {rows.length === 0 ? (
            <p>{t('이 달의 휴가 신청이 없습니다.')}</p>
          ) : (
            <ul>
              {rows.map(item => {
                const empName = empNameOf(item.employee_id);
                const policyName = policies.data?.find(p => p.id === item.leave_policy_id)?.name ?? t('지난 휴가 종류');
                const actions = item.status === 'DRAFT'
                  ? ['SUBMITTED']
                  : item.status === 'SUBMITTED' && props.isDirectorOrAbove
                    ? ['APPROVED', 'REJECTED']
                    : [];
                return (
                  <li key={item.id} className="p-3 border-b grid gap-2 sm:grid-cols-6 sm:items-center">
                    <span>{empName}</span>
                    <span>{policyName}</span>
                    <span>{item.starts_on} ~ {item.ends_on}</span>
                    <span>{formatDaysAndHours(Number(item.units))}</span>
                    <span>{adminLeaveStatusLabel(t, item.status)}</span>
                    <span className="flex flex-wrap gap-2">
                      {actions.map(to => (
                        <button
                          type="button"
                          key={to}
                          disabled={mutation.loading}
                          className="min-h-[44px] px-3 border rounded"
                          onClick={() => void transition(item.id, to)}
                        >
                          {to === 'SUBMITTED' ? t('제출') : to === 'APPROVED' ? t('승인') : t('반려')}
                        </button>
                      ))}
                      {item.status === 'APPROVED' && props.isDirectorOrAbove && (
                        <button
                          type="button"
                          disabled={mutation.loading}
                          className="min-h-[44px] px-3 border rounded"
                          onClick={() => setCancelTarget({ id: item.id, name: empName })}
                        >
                          {t('승인 취소')}
                        </button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <HrLeaveFormModal isOpen={open} onClose={() => setOpen(false)} onSubmit={() => { void query.refetch(); }} />
          <LeaveCancelApprovedModal
            target={cancelTarget}
            onClose={() => setCancelTarget(null)}
            onDone={async () => {
              setCancelTarget(null);
              toast.success(t('승인을 취소했습니다.'));
              await query.refetch();
              await props.onRefresh?.();
            }}
          />
        </>
      )}
    </section>
  );
}
