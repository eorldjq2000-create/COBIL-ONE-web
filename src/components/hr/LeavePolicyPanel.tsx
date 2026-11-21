'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useHrRows } from '@/hooks/hr/useHrRows';
import { policySchema } from '@/hooks/hr/hrSchemas';
import { useHrScope } from '@/hooks/hr/useHrScope';
import { useV2Query } from '@/hooks/v2/useV2Query';
import { v2Fetch, v2Mutate } from '@/lib/v2/client';
import { V2Error } from '@/lib/v2/errors';
import { leaveErrorText } from '@/lib/hr/leaveErrorText';
import { useConfirm } from '@/components/common/confirm/useConfirm';

type LeaveMode = 'OFF' | 'HIRE_DATE' | 'FISCAL_JAN1';
type AttendanceBasis = 'PUNCH' | 'EXCEPTION';

interface Settings {
  mode: LeaveMode;
  attendance_basis: AttendanceBasis;
  started_on: string | null;
  locked: boolean;
}

export function LeavePolicyPanel(props: { onPolicyChanged?: () => void; onNavigateToStaff?: () => void }) {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const scope = useHrScope();
  const query = useHrRows('leave-policies', policySchema);
  const modeName = useId();
  const basisName = useId();

  const load = useCallback(
    (signal: AbortSignal) =>
      v2Fetch<Settings>('/api/v2/hr/leave-accrual/settings', {
        companyId: scope.context.companyId,
        branchId: scope.context.branchId,
        signal,
      }),
    [scope.context.companyId, scope.context.branchId],
  );
  const settings = useV2Query(load, scope.context.enabled);

  const [saved, setSaved] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<{ mode: LeaveMode; attendance_basis: AttendanceBasis } | null>(null);
  const [sending, setSending] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (settings.data) {
      setSaved(settings.data);
    }
  }, [settings.data]);

  useEffect(() => {
    if (saved) {
      setDraft({ mode: saved.mode, attendance_basis: saved.attendance_basis });
    }
  }, [saved]);

  const readErrorCode = settings.error instanceof V2Error ? settings.error.code : null;
  const changed = Boolean(saved && draft && (draft.mode !== saved.mode || draft.attendance_basis !== saved.attendance_basis));

  const handleSave = async () => {
    if (!saved || !draft || !changed || sending) return;
    setSaveError(null);
    if (draft.mode !== saved.mode && draft.mode !== 'OFF') {
      const ok = await confirm({
        message: t('켜면 오늘부터 연차가 법정 기준대로 생깁니다. 첫 연차가 기록되면 방식을 바꿀 수 없습니다. 진행할까요?'),
      });
      if (!ok) return;
    }
    setSending(true);
    try {
      const next = await v2Mutate<Settings>('/api/v2/hr/leave-accrual/settings', {
        method: 'PUT',
        body: JSON.stringify({ mode: draft.mode, attendance_basis: draft.attendance_basis }),
        companyId: scope.context.companyId,
        branchId: scope.context.branchId,
      });
      setSaved(next);
      toast.success(t('저장했습니다.'));
      props.onPolicyChanged?.();
    } catch (err) {
      const code = err instanceof V2Error ? err.code : null;
      setSaveError(leaveErrorText(t, code));
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="space-y-4">
      {settings.error ? (
        <p role="alert">{leaveErrorText(t, readErrorCode)}</p>
      ) : saved && draft ? (
        <div className="space-y-4">
          {saved.locked && (
            <p role="status">{t('연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다.')}</p>
          )}
          <fieldset className="space-y-1">
            <legend className="font-medium">{t('연차 계산 방식')}</legend>
            <label className="flex items-center gap-2 min-h-[44px]">
              <input
                type="radio"
                name={modeName}
                value="OFF"
                checked={draft.mode === 'OFF'}
                disabled={saved.locked}
                onChange={() => setDraft({ ...draft, mode: 'OFF' })}
              />
              {t('끔')}
            </label>
            <label className="flex items-center gap-2 min-h-[44px]">
              <input
                type="radio"
                name={modeName}
                value="HIRE_DATE"
                checked={draft.mode === 'HIRE_DATE'}
                disabled={saved.locked}
                onChange={() => setDraft({ ...draft, mode: 'HIRE_DATE' })}
              />
              {t('입사일 기준')}
            </label>
            <label className="flex items-center gap-2 min-h-[44px]">
              <input
                type="radio"
                name={modeName}
                value="FISCAL_JAN1"
                checked={draft.mode === 'FISCAL_JAN1'}
                disabled={saved.locked}
                onChange={() => setDraft({ ...draft, mode: 'FISCAL_JAN1' })}
              />
              {t('1월 1일 기준')}
            </label>
          </fieldset>

          <fieldset className="space-y-1">
            <legend className="font-medium">{t('출근 기준')}</legend>
            <label className="flex items-center gap-2 min-h-[44px]">
              <input
                type="radio"
                name={basisName}
                value="EXCEPTION"
                checked={draft.attendance_basis === 'EXCEPTION'}
                onChange={() => setDraft({ ...draft, attendance_basis: 'EXCEPTION' })}
              />
              {t('예외 기록 기준')}
            </label>
            <label className="flex items-center gap-2 min-h-[44px]">
              <input
                type="radio"
                name={basisName}
                value="PUNCH"
                checked={draft.attendance_basis === 'PUNCH'}
                onChange={() => setDraft({ ...draft, attendance_basis: 'PUNCH' })}
              />
              {t('출퇴근 기록 기준')}
            </label>
          </fieldset>

          <p>
            {t('연차 계산 시작일')} <span>{saved.started_on ?? t('아직 켜지 않음')}</span>
          </p>
          <p>{t('연차는 법정 기준만큼 자동으로 생깁니다. 더 주는 것은 조정으로 합니다.')}</p>
          <p>{t('저장하면 연차 자동 계산 실행 계정이 지금 로그인한 계정으로 바뀝니다.')}</p>
          {saveError && <p role="alert">{saveError}</p>}
          <button type="button" disabled={!changed || sending} onClick={handleSave} className="min-h-[44px] px-4 border rounded">
            {t('저장')}
          </button>
        </div>
      ) : null}

      <div className="space-y-2">
        <h3>{t('휴가 정책')}</h3>
        {query.error && <p role="alert">{t('휴가 정책을 불러오지 못했습니다.')}</p>}
        <ul>
          {query.data?.map(policy => (
            <li key={policy.id}>
              {policy.name} · {policy.code} · {policy.valid_from} ~ {policy.valid_to ?? t('종료일 없음')}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
