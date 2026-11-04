"use client";

import React from 'react';
import { RefreshCw, AlertCircle } from 'lucide-react';
import { useCompanyOverview } from '@/hooks/useCompanyOverview';
import SubscriptionCard from './SubscriptionCard';
import PaymentsCard from './PaymentsCard';
import UsageTokensCard from './UsageTokensCard';
import SupportTicketsCard from './SupportTicketsCard';
import ErrorsCard from './ErrorsCard';
import AccessLogsCard from './AccessLogsCard';
import IntegrationsCard from './IntegrationsCard';
import AdminNotesCard from './AdminNotesCard';

interface CompanyOverviewTabProps {
  companyId: string;
  company?: any;
  onSwitchTab?: (tabId: 'info' | 'subscription' | 'api' | 'logs') => void;
}

export default function CompanyOverviewTab({ companyId, onSwitchTab }: CompanyOverviewTabProps) {
  const { data, loading, error, refetch, addNote, deleteNote } = useCompanyOverview(companyId);

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <div key={i} className="h-48 bg-neutral-100 dark:bg-neutral-800/60 rounded-xl" />
        ))}
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-8 text-center bg-white dark:bg-neutral-900 rounded-xl border border-red-200 dark:border-red-900/50">
        <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
        <p className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{error}</p>
        <button
          onClick={refetch}
          className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" /> 다시 시도
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 2열 360 개요 카드 그리드 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <SubscriptionCard
          data={data?.subscription?.data}
          error={data?.subscription?.error}
          onViewAll={() => onSwitchTab?.('subscription')}
        />

        <PaymentsCard
          data={data?.payments?.data}
          error={data?.payments?.error}
          company_code={companyId}
        />

        <UsageTokensCard
          data={data?.usageTokens?.data}
          error={data?.usageTokens?.error}
          onViewSubscription={() => onSwitchTab?.('subscription')}
        />

        <IntegrationsCard
          data={data?.integrations?.data}
          error={data?.integrations?.error}
          onViewApiConfig={() => onSwitchTab?.('api')}
        />

        <SupportTicketsCard
          data={data?.supportTickets?.data}
          error={data?.supportTickets?.error}
          company_code={companyId}
        />

        <ErrorsCard
          data={data?.errors?.data}
          error={data?.errors?.error}
          company_code={companyId}
        />

        <AccessLogsCard
          data={data?.accessLogs?.data}
          error={data?.accessLogs?.error}
        />

        <AdminNotesCard
          data={data?.notes?.data}
          error={data?.notes?.error}
          onAddNote={addNote}
          onDeleteNote={deleteNote}
        />
      </div>
    </div>
  );
}
