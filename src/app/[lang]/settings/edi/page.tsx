'use client';

import React, { useState } from 'react';
import PermissionGuard from '@/components/PermissionGuard';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { canEditEdiSettings, canViewEdi } from '@/components/SCM/edi/ediAccess.logic';
import { useEdiPartners } from '@/hooks/scm/useEdiPartners';
import EdiPartnerList from '@/components/SCM/edi/EdiPartnerList';
import EdiPartnerDetail from '@/components/SCM/edi/EdiPartnerDetail';
import EdiPartnerCreateDialog from '@/components/SCM/edi/EdiPartnerCreateDialog';

function EdiSettingsContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const canEdit = canEditEdiSettings(appUser);
  const canView = canViewEdi(appUser);

  const {
    partners,
    currentPartner,
    isLoading,
    isActionLoading,
    error,
    reload,
    createPartner,
    updatePartner,
    transitionStatus,
    archivePartner,
    runConnectionTest,
    saveSecret,
    deleteSecret,
  } = useEdiPartners(selectedPartnerId);

  if (!canView) {
    return (
      <div className="p-12 text-center text-red-500 font-bold bg-white dark:bg-zinc-900 rounded-3xl border border-red-200">
        {t('권한이 없습니다')}
      </div>
    );
  }

  const handleSelectPartner = (id: string) => {
    setSelectedPartnerId(id);
  };

  const handleCreated = (id: string) => {
    setSelectedPartnerId(id);
  };

  return (
    <div>
      {selectedPartnerId && currentPartner ? (
        <EdiPartnerDetail
          partner={currentPartner}
          isActionLoading={isActionLoading}
          onBack={() => setSelectedPartnerId(null)}
          onAction={(action) => transitionStatus(selectedPartnerId, action).then(() => {})}
          onArchive={async (rev) => {
            const res = await archivePartner(selectedPartnerId, rev);
            if (res.ok) setSelectedPartnerId(null);
          }}
          onSave={(form) => updatePartner(selectedPartnerId, form)}
          onTestConnection={() => runConnectionTest(selectedPartnerId)}
          onSaveSecret={(kind, value) => saveSecret(selectedPartnerId, kind, value)}
          onDeleteSecret={() => deleteSecret(selectedPartnerId)}
          onRefresh={() => reload()}
          error={error}
        />
      ) : (
        <EdiPartnerList
          partners={partners}
          isLoading={isLoading}
          error={error}
          canEdit={canEdit}
          onSelect={handleSelectPartner}
          onOpenCreate={() => setIsCreateOpen(true)}
          onRetry={reload}
        />
      )}

      <EdiPartnerCreateDialog
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreate={createPartner}
        onCreated={handleCreated}
      />
    </div>
  );
}

export default function EdiSettingsPage() {
  const { t } = useLanguage();
  return (
    <div className="w-full max-w-[1200px] mx-auto p-4 md:p-8">
      <PermissionGuard
        permissionKey="canManageSettings"
        fallback={
          <div className="p-12 text-center text-red-500 font-bold bg-white dark:bg-zinc-900 rounded-3xl border border-red-200">
            {t('권한이 없습니다')}
          </div>
        }
      >
        <EdiSettingsContent />
      </PermissionGuard>
    </div>
  );
}
