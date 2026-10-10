"use client";

import { useState } from 'react';
import { X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Client } from '@/hooks/useClientsContent';
import { usePortalClient } from './usePortalClient';
import { portalErrorText } from './portalModal.logic';
import { PortalUserList } from './PortalUserList';
import { PortalInviteForm } from './PortalInviteForm';
import { PortalLinkResult } from './PortalLinkResult';
import { PortalDisableDialog } from './PortalDisableDialog';
import { PortalAccessLogView } from './PortalAccessLogView';
import type { PortalUserListItem } from './portalRequests';

interface PortalClientModalProps {
  client: Client;
  onClose: () => void;
}

export function PortalClientModal({ client, onClose }: PortalClientModalProps) {
  const { t } = useLanguage();
  const {
    data, status, errorCode, busy, linkResult, reload,
    invite, resend, revoke, resetLink, disable, setShowLedger, clearLinkResult,
  } = usePortalClient(client.id);

  const [view, setView] = useState<'main' | 'logs'>('main');
  const [subView, setSubView] = useState<'none' | 'invite' | 'disable'>('none');
  const [disableTarget, setDisableTarget] = useState<PortalUserListItem | null>(null);
  const [reinviteDefaults, setReinviteDefaults] = useState<{ email: string; name: string } | null>(null);

  const handleClose = () => {
    clearLinkResult();
    onClose();
  };

  const nameOnlyTotal = data
    ? data.name_only_counts.orders + data.name_only_counts.receivables + data.name_only_counts.invoices
    : 0;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
        <div className="w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-2xl bg-white dark:bg-neutral-900 rounded-none sm:rounded-2xl border-0 sm:border border-neutral-200 dark:border-neutral-800 shadow-xl flex flex-col overflow-hidden">
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <h2 className="text-base font-bold text-neutral-900 dark:text-white truncate">
              {t('{name} — 거래처 조회 포털').replace('{name}', client.client_name)}
            </h2>
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('닫기')}
              className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-lg transition-colors min-h-[44px]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            {view === 'logs' ? (
              <PortalAccessLogView clientId={client.id} users={data?.users || []} t={t} onBack={() => setView('main')} />
            ) : status === 'loading' ? (
              <div className="space-y-3 py-6">
                <div className="h-12 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
                <div className="h-12 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
                <div className="h-12 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
              </div>
            ) : status === 'error' ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-red-500 font-medium">{portalErrorText(errorCode, t)}</p>
                <button
                  type="button"
                  onClick={() => void reload()}
                  className="px-4 py-2 text-xs font-bold text-blue-600 bg-blue-50 dark:bg-blue-900/30 rounded-lg min-h-[44px]"
                >
                  {t('다시 시도')}
                </button>
              </div>
            ) : data ? (
              <>
                {nameOnlyTotal > 0 && (
                  <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300">
                    {t('이 거래처 이름으로만 저장된 거래 약 {n}건은 포털에 보이지 않습니다.').replace('{n}', String(nameOnlyTotal))}
                  </div>
                )}

                {linkResult && <PortalLinkResult result={linkResult} t={t} onClose={clearLinkResult} />}

                {!linkResult && subView === 'invite' && (
                  <PortalInviteForm
                    defaultEmail={reinviteDefaults?.email || client.email || ''}
                    defaultName={reinviteDefaults?.name || ''}
                    busy={busy}
                    t={t}
                    onSubmit={async (email, name) => {
                      const ok = await invite(email, name);
                      if (ok) { setSubView('none'); setReinviteDefaults(null); }
                      return ok;
                    }}
                    onCancel={() => { setSubView('none'); setReinviteDefaults(null); }}
                  />
                )}

                {!linkResult && subView === 'disable' && disableTarget && (
                  <PortalDisableDialog
                    user={disableTarget}
                    busy={busy}
                    t={t}
                    onConfirm={async (reason) => {
                      const ok = await disable(disableTarget.uid, reason);
                      if (ok) { setDisableTarget(null); setSubView('none'); }
                      return ok;
                    }}
                    onCancel={() => { setDisableTarget(null); setSubView('none'); }}
                  />
                )}

                <PortalUserList
                  data={data}
                  nowMs={Date.now()}
                  busy={busy}
                  t={t}
                  onInvite={() => { setReinviteDefaults(null); setSubView('invite'); }}
                  onReset={(uid) => { void resetLink(uid); }}
                  onDisable={(user) => { setDisableTarget(user); setSubView('disable'); }}
                  onReinvite={(user) => { setReinviteDefaults({ email: user.email, name: user.name }); setSubView('invite'); }}
                  onResend={(id) => { void resend(id); }}
                  onRevoke={(id) => { void revoke(id); }}
                />

                {data.can_manage_settings && (
                  <div className="pt-6 border-t border-neutral-200 dark:border-neutral-800 space-y-4">
                    <h4 className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                      {t('회사 전체 설정')}
                    </h4>
                    <div className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl border border-neutral-200 dark:border-neutral-700">
                      <div className="space-y-0.5 pr-4">
                        <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">{t('원장 조회')}</span>
                        <p className="text-xs text-neutral-500">
                          {t('끄면 모든 거래처 포털에서 원장(입출 내역)이 숨겨지고 잔액만 보입니다.')}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={data.show_ledger}
                        disabled={busy}
                        onClick={() => void setShowLedger(!data.show_ledger)}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                          data.show_ledger ? 'bg-blue-600' : 'bg-neutral-300 dark:bg-neutral-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            data.show_ledger ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setView('logs')}
                        className="px-3 py-2 text-xs font-bold text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors min-h-[44px]"
                      >
                        {t('접속 기록 보기')}
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
