import React, { useEffect, useState } from 'react';
import { CreditCard } from "lucide-react";
import CollectionsTab from '@/components/sales/CollectionsTab';
import { collection, query, where, orderBy, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';

const MASTER_RANK_WEIGHT = 100; // 적절한 마스터 권한 점수로 변경 가능 (예: 100)

const getCollectionsQuery = (db: any, user: any, companyCode: string) => {
  const baseRef = collection(db, 'Companies', companyCode, 'clientReceivables');
  
  // 본사 마스터 권한이 아닐 때만 지점 필터링 쿼리를 동적으로 추가
  if (user.rankWeight < MASTER_RANK_WEIGHT) {
    return query(baseRef, where('branch', '==', user.branch), orderBy('dueDate', 'asc'));
  }
  
  // 마스터 권한은 전사 데이터 조회 가능
  return query(baseRef, orderBy('dueDate', 'asc'));
};

export default function SalesCollectionsFrame({
  collections, canWrite, setShowCollectionForm, handleDeleteCollection
}: any) {
  const { appUser } = useAuth();
  const [realClientReceivables, setRealClientReceivables] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchReceivables() {
      if (!appUser?.company_code) return;
      try {
        const q = getCollectionsQuery(db, appUser, appUser.company_code);
        const snap = await getDocs(q);
        const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setRealClientReceivables(data);
      } catch (error) {
        console.error("Failed to fetch client receivables", error);
      } finally {
        setLoading(false);
      }
    }
    fetchReceivables();
  }, [appUser]);

  return (
    <div className="w-full h-full bg-gray-50 dark:bg-[#0a0a0a] overflow-y-auto no-scrollbar">
      <div className="flex flex-col min-h-full p-4 md:p-6 gap-6">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shrink-0">
          <div>
            <h2 className="text-xl font-extrabold text-neutral-900 dark:text-white">수금 관리</h2>
            <p className="text-xs text-neutral-500 mt-1">미수금 내역과 수금 처리 현황을 관리합니다.</p>
          </div>
        </div>
        <CollectionsTab
          collections={collections}
          clientReceivables={realClientReceivables}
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
