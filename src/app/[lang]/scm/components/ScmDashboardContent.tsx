'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { v2List } from '@/lib/v2/client';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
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

async function countPendingInbound(companyId: string): Promise<number | null> {
  const limit = 100;
  const seen = new Set<string>();
  const pending = new Set<string>();
  let offset = 0;
  try {
    while (true) {
      const page = await v2List<Record<string, unknown>>('purchase-orders', { limit, offset }, { companyId });
      if (page.limit !== limit || page.offset !== offset || !Array.isArray(page.rows) || page.rows.length > limit) return null;
      const previousSize = seen.size;
      for (const row of page.rows) {
        if (typeof row.id !== 'string' || typeof row.status !== 'string') return null;
        seen.add(row.id);
        if (row.status === 'ISSUED' || row.status === 'PARTIALLY_RECEIVED') pending.add(row.id);
      }
      if (page.rows.length < limit) return pending.size;
      if (seen.size === previousSize) return null;
      offset += limit;
    }
  } catch { return null; }
}

export function ScmDashboardContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const lang = (useParams()?.lang as string) || 'ko';
  const [loading, setLoading] = useState(true);
  const [isTrackingModalOpen, setIsTrackingModalOpen] = useState(false);
  const [kpiData, setKpiData] = useState<{
    shipmentsCount: number;
    inboundPendingCount: number | null;
    returnsCount: number;
    qualityClaimsCount: number;
  }>({ shipmentsCount: 0, inboundPendingCount: null, returnsCount: 0, qualityClaimsCount: 0 });
  const isKpiEmpty = kpiData.shipmentsCount === 0 && (kpiData.inboundPendingCount === 0 || kpiData.inboundPendingCount === null) &&
    kpiData.returnsCount === 0 && kpiData.qualityClaimsCount === 0;

  const fetchKpi = useCallback(async () => {
    const cc = appUser?.company_code;
    if (!cc) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [shipRes, retRes, claimRes, inboundCount] = await Promise.all([
        v2List<Record<string, unknown>>('shipments', { limit: 50 }, { companyId: cc }),
        v2List<Record<string, unknown>>('sales-returns', { limit: 50 }, { companyId: cc }),
        v2List<Record<string, unknown>>('quality-claims', { limit: 50 }, { companyId: cc }),
        countPendingInbound(cc),
      ]);

      setKpiData({
        shipmentsCount: shipRes.rows.length,
        inboundPendingCount: inboundCount,
        returnsCount: retRes.rows.filter(d => d.status === 'REQUESTED').length,
        qualityClaimsCount: claimRes.rows.filter(d => d.status === 'RECEIVED').length,
      });
    } catch (err) {
      setKpiData(previous => ({ ...previous, inboundPendingCount: null }));
      console.error("SCM KPI Fetch error:", err);
      toast.error(t("SCM 지표 데이터를 불러오는 중 오류가 발생했습니다."));
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code, t]);

  useEffect(() => {
    if (!appUser?.company_code) return;
    if (isDemoMode) {
      setKpiData({ shipmentsCount: 12, inboundPendingCount: 4, returnsCount: 2, qualityClaimsCount: 1 });
      setLoading(false);
      return;
    }
    fetchKpi();
  }, [appUser?.company_code, isDemoMode, fetchKpi]);

  useV2Realtime(appUser?.company_code, ['shipment', 'sales_return', 'quality_claim', 'purchase_order'], fetchKpi);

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
