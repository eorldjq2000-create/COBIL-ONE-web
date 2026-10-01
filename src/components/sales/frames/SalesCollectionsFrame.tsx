"use client";

import React from 'react';
import CollectionsTab from '@/components/sales/CollectionsTab';
import { useLanguage } from "@/contexts/LanguageContext";

interface SalesCollectionsFrameProps {
  collections: any[];
  clientReceivables: any[];
  canWrite: boolean;
  setShowCollectionForm: (show: boolean) => void;
  handleDeleteCollection: (id: string) => void;
}

export default function SalesCollectionsFrame({
  collections,
  clientReceivables,
  canWrite,
  setShowCollectionForm,
  handleDeleteCollection,
}: SalesCollectionsFrameProps) {
  const { t } = useLanguage();

  return (
    <div className="w-full h-full bg-gray-50 dark:bg-[#0a0a0a] overflow-y-auto no-scrollbar">
      <div className="flex flex-col min-h-full p-4 md:p-6 gap-6">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shrink-0">
          <div>
            <h2 className="text-xl font-extrabold text-neutral-900 dark:text-white">{t('수금 관리')}</h2>
            <p className="text-xs text-neutral-500 mt-1">{t('미수금 내역과 수금 처리 현황을 관리합니다.')}</p>
          </div>
        </div>
        <CollectionsTab
          collections={collections}
          clientReceivables={clientReceivables}
          canWrite={canWrite}
          setShowCollectionForm={setShowCollectionForm}
          handleDeleteCollection={handleDeleteCollection}
        />
      </div>

      {/* Spacer for bottom scroll padding (Epic rule) */}
      <div className="h-[200px] shrink-0 w-full" />
    </div>
  );
}
