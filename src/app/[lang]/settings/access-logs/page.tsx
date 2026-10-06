'use client';
import React from 'react';
import PermissionGuard from "@/components/PermissionGuard";
import AccessLogsContent from "./components/AccessLogsContent";
import { useLanguage } from '@/contexts/LanguageContext';

export default function AccessLogsPage() {
  const { t } = useLanguage();
  return (
    <div className="w-full max-w-[1200px] mx-auto p-4 md:p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
          {t('접속기록 점검')}
        </h1>
        <p className="text-sm text-neutral-500 mt-2">
          {t('개인정보 취급자의 접속기록을 점검하고 보존 내역을 확인합니다.')}
        </p>
      </div>
      
      <PermissionGuard permissionKey="canManageSettings" fallback={
        <div className="p-12 text-center text-red-500 font-bold bg-white dark:bg-neutral-900 rounded-3xl border border-red-200">
          {t('권한이 없습니다. 최고 관리자만 접속기록을 점검할 수 있습니다.')}
        </div>
      }>
        <AccessLogsContent />
      </PermissionGuard>
    </div>
  );
}
