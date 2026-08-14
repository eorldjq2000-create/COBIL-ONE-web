"use client";

import React, { useEffect, useState } from 'react';
import { CreditCard } from "lucide-react";
import CollectionsTab from '@/components/sales/CollectionsTab';
import { collection, query, where, orderBy, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";

const MASTER_RANK_WEIGHT = 100; // 적절한 마스터 권한 점수로 변경 가능 (예: 100)

const getCollectionsQuery = (db: any, user: any, company_code: string) => {
  const baseRef = collection(db, 'Companies', company_code, 'clientReceivables');
  
  // 본사 마스터 권한이 아닐 때만 지점 필터링 쿼리를 동적으로 추가
  if (user.rankWeight < MASTER_RANK_WEIGHT) {
    return query(baseRef, where('branch', '==', user.branch), orderBy('dueDate', 'asc'));
  }
  
  // 마스터 권한은 전사 데이터 조회 가능
  return query(baseRef, orderBy('dueDate', 'asc'));
};

export default function SalesCollectionsFrame({
  collections, clientReceivables, canWrite, setShowCollectionForm, handleDeleteCollection
}: any) {
    const { t } = useLanguage();
  const { appUser } = useAuth();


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
