'use client';

import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { EdiPartner } from './ediPartner.logic';
import EdiStatusBar from './EdiStatusBar';
import EdiConnectionForm from './EdiConnectionForm';
import EdiItemMapTab from './EdiItemMapTab';
import EdiCarrierMapTab from './EdiCarrierMapTab';
import EdiPortalColumnsTab from './EdiPortalColumnsTab';
import { useAuth } from '@/contexts/AuthContext';
import { canEditEdiSettings } from './ediAccess.logic';

interface EdiPartnerDetailProps {
  partner: EdiPartner;
  isActionLoading: boolean;
  onBack: () => void;
  onAction: (action: 'TO_TEST' | 'GO_LIVE' | 'PAUSE' | 'RESUME') => Promise<void>;
  onArchive: (rev: number) => Promise<void>;
  onSave: (form: Record<string, any>) => Promise<{ ok: boolean; error?: string }>;
  onTestConnection: () => Promise<{ ok: boolean; code?: string }>;
  onSaveSecret: (kind: 'password' | 'private_key', value: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteSecret: () => Promise<{ ok: boolean; error?: string }>;
  onRefresh: () => void;
  error?: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  SETUP: '구축 중',
  TEST: '시험',
  LIVE: '운영',
  PAUSED: '일시 중지',
};

const SETUP_FEE_LABELS: Record<string, string> = {
  UNBILLED: '미청구',
  BILLED: '청구함',
  PAID: '입금 확인',
};

export default function EdiPartnerDetail({
  partner,
  isActionLoading,
  onBack,
  onAction,
  onArchive,
  onSave,
  onTestConnection,
  onSaveSecret,
  onDeleteSecret,
  onRefresh,
  error,
}: EdiPartnerDetailProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const canEdit = canEditEdiSettings(appUser);
  const [tab, setTab] = React.useState<'conn' | 'item' | 'carrier' | 'portal'>('conn');

  const getStatusText = () => {
    if (partner.status === 'SETUP') return t('구축 중');
    if (partner.status === 'TEST') return t('시험');
    if (partner.status === 'LIVE') return t('운영');
    if (partner.status === 'PAUSED') return t('일시 중지');
    return partner.status;
  };

  const getFeeText = () => {
    if (partner.setup_fee?.state === 'BILLED') return t('청구함');
    if (partner.setup_fee?.state === 'PAID') return t('입금 확인');
    return t('미청구');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                {partner.client_name || partner.client_id}
              </h2>
              <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                {getStatusText()}
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {t('구축비')}: {getFeeText()}
            </p>
          </div>
        </div>
      </div>

      <EdiStatusBar
        partner={partner}
        isActionLoading={isActionLoading}
        onAction={onAction}
        onArchive={onArchive}
        onRefresh={onRefresh}
        error={error}
      />

      <div className="border-b border-zinc-200 dark:border-zinc-800">
        <nav className="flex space-x-4 overflow-x-auto min-w-0">
          <button type="button" onClick={() => setTab('conn')} className={`py-3 px-1 border-b-2 text-sm font-semibold min-h-[44px] whitespace-nowrap ${tab === 'conn' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-zinc-500 hover:text-zinc-700'}`}>{t('연결 정보')}</button>
          <button type="button" onClick={() => setTab('item')} className={`py-3 px-1 border-b-2 text-sm font-semibold min-h-[44px] whitespace-nowrap ${tab === 'item' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-zinc-500 hover:text-zinc-700'}`}>{t('품번 대응표')}({(partner as any).itemmap_count || 0})</button>
          <button type="button" onClick={() => setTab('carrier')} className={`py-3 px-1 border-b-2 text-sm font-semibold min-h-[44px] whitespace-nowrap ${tab === 'carrier' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-zinc-500 hover:text-zinc-700'}`}>{t('운송사 코드')}({Object.keys(partner.carrier_map || {}).length})</button>
          {partner.transport === 'PORTAL' && <button type="button" onClick={() => setTab('portal')} className={`py-3 px-1 border-b-2 text-sm font-semibold min-h-[44px] whitespace-nowrap ${tab === 'portal' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-zinc-500 hover:text-zinc-700'}`}>{t('포털 양식')}</button>}
        </nav>
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-6 shadow-sm">
        {tab === 'conn' && <EdiConnectionForm partner={partner} isActionLoading={isActionLoading} onSave={onSave} onTestConnection={onTestConnection} onSaveSecret={onSaveSecret} onDeleteSecret={onDeleteSecret} />}
        {tab === 'item' && <EdiItemMapTab partnerId={partner.partner_id} canEdit={canEdit} />}
        {tab === 'carrier' && <EdiCarrierMapTab partner={partner} canEdit={canEdit} onSave={onSave} isActionLoading={isActionLoading} />}
        {tab === 'portal' && partner.transport === 'PORTAL' && <EdiPortalColumnsTab partner={partner} canEdit={canEdit} onSave={onSave} isActionLoading={isActionLoading} />}
      </div>
    </div>
  );
}
