"use client";
import React from "react";
import { useRouter, useParams } from "next/navigation";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { canManageHr } from "@/utils/permissions/clientPermissions";
import FirstDataEmptyState from "@/components/common/FirstDataEmptyState";
import { useHrDashboard } from "@/hooks/useHrDashboard";
import { HrAccessDenied } from "@/components/hr/HrAccessDenied";
import Footer from "@/components/Footer";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import { HrModals } from "./HrModals"; import { HrDashboardFrame } from "./HrDashboardFrame";
import { HrAttendanceFrame } from "./HrAttendanceFrame"; import { HrPayrollFrame } from "./HrPayrollFrame";
import { HrLeaveFrame } from "./HrLeaveFrame"; import { HrStaffFrame } from "./HrStaffFrame";
import { HrComplianceFrame } from "./HrComplianceFrame";

export function HrClientWrapper() {
  const router = useRouter();
  const { t } = useLanguage();
  const { isDemoMode } = useFeatureFlags();
  const lang = (useParams()?.lang as string) || 'ko';
  const { appUser } = useAuth();
  const hr = useHrDashboard();

  if (appUser && !hr.canViewHR) {
    return <HrAccessDenied />;
  }

  const visibleBranches = hr.effectiveBranchFilter && hr.effectiveBranchFilter.length > 0 ? hr.effectiveBranchFilter : hr.uniqueBranches;

  const handleSnapChange = (id: string) => {
    const route = id.replace("hr-", "");
    const newUrl = route === "dashboard" ? `/${lang}/hr` : `/${lang}/hr?tab=${route}`;
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
    hr.switchTab(route);
  };

  return (
    <SubscriptionGuard moduleId="hr">
      <FirstDataEmptyState isEmpty={!hr.loading && !isDemoMode && hr.allStaff.length <= 1}
        message={t('아직 등록된 직원이 없습니다')} actionLabel={t('직원 관리로 이동')} href={`/${lang}/hr?tab=staff`}
        canCreate={canManageHr(appUser)} />
      <SnapScrollContainer initialId={`hr-${hr.tab || 'dashboard'}`} onSnapChange={handleSnapChange}>
        <section id="hr-dashboard" className="w-full shrink-0"><HrDashboardFrame hr={hr} /></section>
        <section id="hr-attendance" className="w-full shrink-0"><HrAttendanceFrame hr={hr} visibleBranches={visibleBranches} /></section>
        <section id="hr-payroll" className="w-full shrink-0"><HrPayrollFrame hr={hr} visibleBranches={visibleBranches} /></section>
        <section id="hr-leave" className="w-full shrink-0"><HrLeaveFrame hr={hr} visibleBranches={visibleBranches} /></section>
        <section id="hr-staff" className="w-full shrink-0"><HrStaffFrame hr={hr} /></section>
        <section id="hr-compliance" className="w-full shrink-0"><HrComplianceFrame /></section>

        <section 
          id="hr-footer"
          className="w-full shrink-0 bg-gray-900"
        >
          <Footer />
        </section>
      </SnapScrollContainer>

      <HrModals
        hr={hr}
        company_code={appUser?.company_code || ""}
        companyName={appUser?.company_name || "우리회사"}
      />
    </SubscriptionGuard>
  );
}
