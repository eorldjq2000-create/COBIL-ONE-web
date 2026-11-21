'use client';

import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useHrScope } from '@/hooks/hr/useHrScope';
import { useConfirm } from '@/components/common/confirm/useConfirm';
import { formatDaysAndHours, type LeavePolicyOption } from '@/hooks/hr/useLeaveBalance';
import { leaveStatusLabel } from '@/lib/hr/leaveDisplay';
import { leaveErrorText } from '@/lib/hr/leaveErrorText';
import { V2Error, v2Fetch, v2Mutate } from '@/lib/v2/client';
import { useV2Query } from '@/hooks/v2/useV2Query';

type LeaveRequestRow = {
  id: string;
  document_no: string;
  leave_policy_id: string;
  starts_on: string;
  ends_on: string;
  units: string;
  status: string;
  cancelled: boolean;
  display_status: string;
};

type Props = {
  reloadKey: number;
  policies: LeavePolicyOption[];
  onChanged: () => void;
  onRequest: () => void;
};

export function MyLeaveRequests({ reloadKey, policies, onChanged, onRequest }: Props) {
  const { t } = useLanguage();
  const scope = useHrScope();
  const confirm = useConfirm();
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const load = useCallback(
    (signal: AbortSignal) =>
      v2Fetch<{ rows: LeaveRequestRow[] }>('/api/v2/hr/me/leave-requests', {
        companyId: scope.context.companyId,
        branchId: scope.context.branchId,
        signal,
      }),
    [scope.context.companyId, scope.context.branchId, reloadKey]
  );

  const query = useV2Query(load, scope.context.enabled);

  const handleCancel = async (rowId: string) => {
    setCancelError(null);
    const ok = await confirm({
      message: t('이 신청을 철회할까요? 철회하면 다시 신청해야 합니다.'),
      danger: true,
    });
    if (!ok) return;

    setCancellingId(rowId);
    try {
      await v2Mutate(`/api/v2/hr/me/leave-requests/${encodeURIComponent(rowId)}/cancel`, {
        method: 'POST',
        body: '{}',
        companyId: scope.context.companyId,
        branchId: scope.context.branchId,
      });
      toast.success(t('철회했습니다.'));
      void query.refetch();
      onChanged();
    } catch (err) {
      const code = err instanceof V2Error ? err.code : null;
      setCancelError(leaveErrorText(t, code));
      void query.refetch();
    } finally {
      setCancellingId(null);
    }
  };

  if (query.loading) {
    return <p className="text-sm text-slate-500">{t('불러오는 중')}</p>;
  }

  if (query.error) {
    const code = query.error instanceof V2Error ? query.error.code : null;
    return (
      <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-4">
        <div role="alert" className="text-sm text-red-700">
          {leaveErrorText(t, code)}
        </div>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="min-h-[44px] rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700"
        >
          {t('다시 시도')}
        </button>
      </div>
    );
  }

  const rows = query.data?.rows ?? [];
  if (rows.length === 0) {
    return (
      <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-6 text-center">
        <p className="text-sm text-slate-600">{t('신청 내역이 없습니다.')}</p>
        <button
          type="button"
          onClick={onRequest}
          className="min-h-[44px] rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          {t('휴가 신청')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {cancelError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {cancelError}
        </div>
      )}
      <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {rows.map((row) => {
          const policyName =
            policies.find((p) => p.id === row.leave_policy_id)?.name ?? t('지난 휴가 종류');
          return (
            <li key={row.id} className="grid gap-1 p-4 text-sm sm:grid-cols-6 sm:items-center">
              <span className="font-medium text-slate-900">{row.document_no}</span>
              <span className="text-slate-700">{policyName}</span>
              <span className="text-slate-600">{`${row.starts_on} ~ ${row.ends_on}`}</span>
              <span className="text-slate-700">{formatDaysAndHours(Number(row.units))}</span>
              <span className="font-medium text-slate-800">
                {leaveStatusLabel(t, row.display_status)}
              </span>
              <div className="flex justify-end">
                {row.display_status === 'SUBMITTED' && (
                  <button
                    type="button"
                    disabled={cancellingId === row.id}
                    onClick={() => void handleCancel(row.id)}
                    className="min-h-[44px] rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    {t('철회')}
                  </button>
                )}
                {row.display_status === 'APPROVED' && (
                  <span className="text-xs text-slate-500">
                    {t('승인된 휴가 취소는 인사 담당에게 요청하세요.')}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
