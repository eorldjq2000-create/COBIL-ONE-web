'use client';
import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, getDocs, limit } from 'firebase/firestore';
import { getScopedDocs } from '@/lib/branch/clientScope';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { hasPermission } from '@/utils/permissions';
import { ParcelTrackingModal } from "@/components/common/ParcelTrackingModal";
import FirstDataEmptyState from '@/components/common/FirstDataEmptyState';
import ModalPortal from '@/components/common/ModalPortal';
import { toast } from 'sonner';
import { ScmHeader } from './ScmHeader';
import { ScmKpiSummary } from './ScmKpiSummary';
import { ScmModuleGrid } from './ScmModuleGrid';

export function ScmDashboardContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const lang = (useParams()?.lang as string) || 'ko';
  const [loading, setLoading] = useState(true);
  const [isTrackingModalOpen, setIsTrackingModalOpen] = useState(false);
  const [kpiData, setKpiData] = useState({ shipmentsCount: 0, inboundPendingCount: 0, returnsCount: 0, qualityClaimsCount: 0 });
  const isKpiEmpty = kpiData.shipmentsCount === 0 && kpiData.inboundPendingCount === 0 &&
    kpiData.returnsCount === 0 && kpiData.qualityClaimsCount === 0;

  useEffect(() => {
    if (!appUser?.company_code) return;
    
    if (isDemoMode) {
      setKpiData({ shipmentsCount: 12, inboundPendingCount: 4, returnsCount: 2, qualityClaimsCount: 1 });
      setLoading(false);
      return;
    }
    
    const fetchKpi = async () => {
      const cc = appUser?.company_code;
      if (!cc) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [shipSnap, inSnap, retSnap, claimSnap] = await Promise.all([
          getScopedDocs(query(collection(db, 'Companies', cc, 'Shipments'), limit(50)), { limit: 50 }),
          getScopedDocs(query(collection(db, 'Companies', cc, 'InboundOrders'), limit(50)), { limit: 50 }),
          getScopedDocs(query(collection(db, 'Companies', cc, 'Returns'), limit(50)), { limit: 50 }),
          getScopedDocs(query(collection(db, 'Companies', cc, 'QualityClaims'), limit(50)), { limit: 50 }),
        ]);

        setKpiData({
          shipmentsCount: shipSnap.size,
          inboundPendingCount: inSnap.docs.filter(d => d.data().status === 'PENDING').length,
          returnsCount: retSnap.docs.filter(d => d.data().status === 'PENDING_RETURN').length,
          qualityClaimsCount: claimSnap.docs.filter(d => d.data().status === 'SUBMITTED').length,
        });
      } catch (err) {
        console.error("SCM KPI Fetch error:", err);
        toast.error("SCM 지표 데이터를 불러오는 중 오류가 발생했습니다.");
      } finally {
        setLoading(false);
      }
    };
    fetchKpi();
  }, [appUser?.company_code, isDemoMode]);

  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6">
      <ScmHeader
        onOpenTrackingModal={() => setIsTrackingModalOpen(true)}
        t={t}
      />
      <FirstDataEmptyState isEmpty={!loading && !isDemoMode && isKpiEmpty}
        message={t('아직 물류 데이터가 없습니다')} actionLabel={t('첫 발주 등록')} href={`/${lang}/orders/purchase-orders`}
        canCreate={hasPermission(appUser, 'canApproveOrders')} />

      {isTrackingModalOpen && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <ParcelTrackingModal onClose={() => setIsTrackingModalOpen(false)} />
        </div>
        </ModalPortal>
      )}

      <ScmKpiSummary
        kpiData={kpiData}
        loading={loading}
        t={t}
      />

      <ScmModuleGrid t={t} />
    </div>
  );
}
