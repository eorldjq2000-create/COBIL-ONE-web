'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLeaveBalance } from '@/hooks/hr/useLeaveBalance';
import { LeaveBalanceCards } from '@/components/hr/leave/LeaveBalanceCards';
import { MyLeaveRequests } from '@/components/hr/leave/MyLeaveRequests';
import { HrLeaveFormModal } from '@/components/hr/HrLeaveFormModal';
import { leaveErrorText } from '@/lib/hr/leaveErrorText';

export default function MyLeaveClient() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<'balance' | 'requests'>('balance');
  const [asOf, setAsOf] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const balance = useLeaveBalance({ asOf: asOf || undefined });

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 pb-24 sm:p-6 sm:pb-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-slate-900">{t('내 연차')}</h1>
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white p-4 sm:static sm:border-0 sm:bg-transparent sm:p-0">
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="min-h-[44px] w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 sm:w-auto"
          >
            {t('휴가 신청')}
          </button>
        </div>
      </div>

      <div role="tablist" className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'balance'}
          onClick={() => setTab('balance')}
          className={`min-h-[44px] border-b-2 px-4 text-sm font-medium ${
            tab === 'balance' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-600'
          }`}
        >
          {t('내 연차')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'requests'}
          onClick={() => setTab('requests')}
          className={`min-h-[44px] border-b-2 px-4 text-sm font-medium ${
            tab === 'requests' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-600'
          }`}
        >
          {t('내 신청')}
        </button>
      </div>

      <div role="tabpanel">
        {tab === 'balance' ? (
          <div className="space-y-4">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
              {t('기준일')}
              <input
                type="date"
                value={asOf || balance.data?.today || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) setAsOf(val);
                }}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
            </label>
            {balance.loading && <p className="text-sm text-slate-500">{t('불러오는 중')}</p>}
            {!balance.loading && balance.errorCode && (
              <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-4">
                <div role="alert" className="text-sm text-red-700">
                  {leaveErrorText(t, balance.errorCode)}
                </div>
                <button
                  type="button"
                  onClick={() => void balance.refetch()}
                  className="min-h-[44px] rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700"
                >
                  {t('다시 시도')}
                </button>
              </div>
            )}
            {!balance.loading && !balance.errorCode && balance.data && (
              <LeaveBalanceCards view={balance.data} />
            )}
          </div>
        ) : (
          <MyLeaveRequests
            reloadKey={reloadKey}
            policies={balance.data?.policies ?? []}
            onChanged={() => void balance.refetch()}
            onRequest={() => setFormOpen(true)}
          />
        )}
      </div>

      <HrLeaveFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmit={() => {
          void balance.refetch();
          setReloadKey((k) => k + 1);
        }}
      />
    </div>
  );
}
