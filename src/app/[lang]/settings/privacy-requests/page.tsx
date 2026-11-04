'use client';

import React from 'react';
import PermissionGuard from '@/components/PermissionGuard';
import PrivacyRequestsContent from './components/PrivacyRequestsContent';
import { useLanguage } from '@/contexts/LanguageContext';

export default function CustomerPrivacyRequestsPage() {
  const { t } = useLanguage();

  return (
    <div className="w-full max-w-[1200px] mx-auto p-4 md:p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
          {t('privacy_req_page_title')}
        </h1>
        <p className="text-sm text-neutral-500 mt-2">
          {t('privacy_req_page_subtitle')}
        </p>
      </div>

      <PermissionGuard
        permissionKey="canManageSettings"
        fallback={
          <div className="p-12 text-center text-red-500 font-bold bg-white dark:bg-neutral-900 rounded-3xl border border-red-200">
            {t('privacy_req_no_permission')}
          </div>
        }
      >
        <PrivacyRequestsContent />
      </PermissionGuard>
    </div>
  );
}
