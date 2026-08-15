"use client";

import React, { Suspense } from "react";
import { useRouter } from "next/navigation";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useHrDashboard } from "@/hooks/useHrDashboard";
import { HrAccessDenied } from "@/components/hr/HrAccessDenied";
import Footer from "@/components/Footer";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";

import { HrModals } from "./components/HrModals";
import { HrDashboardFrame } from "./components/HrDashboardFrame";
import { HrAttendanceFrame } from "./components/HrAttendanceFrame";
import { HrPayrollFrame } from "./components/HrPayrollFrame";
import { HrLeaveFrame } from "./components/HrLeaveFrame";
import { HrStaffFrame } from "./components/HrStaffFrame";
import { HrComplianceFrame } from "./components/HrComplianceFrame";

function HRContent() {
  const router = useRouter();
  const { appUser } = useAuth();
  const hr = useHrDashboard();

  if (appUser && !hr.canViewHR) {
    return <HrAccessDenied />;
  }

  const visibleBranches = hr.effectiveBranchFilter && hr.effectiveBranchFilter.length > 0 ? hr.effectiveBranchFilter : hr.uniqueBranches;

  const handleSnapChange = (id: string) => {
    const route = id.replace("hr-", "");
    const newUrl = route === "dashboard" ? "/hr" : `/hr?tab=${route}`;
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
    hr.switchTab(route);
  };

  return (
    <SubscriptionGuard moduleId="hr">
      <SnapScrollContainer initialId={`hr-${hr.tab || 'dashboard'}`} onSnapChange={handleSnapChange}>
        <HrDashboardFrame hr={hr} />
        <HrAttendanceFrame hr={hr} visibleBranches={visibleBranches} />
        <HrPayrollFrame hr={hr} visibleBranches={visibleBranches} />
        <HrLeaveFrame hr={hr} visibleBranches={visibleBranches} />
        <HrStaffFrame hr={hr} />
        <HrComplianceFrame />

        <section 
          id="hr-footer"
          className="w-full shrink-0 bg-gray-900"
          style={{ scrollSnapAlign: "end" }}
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

export default function HRModule() {
  const { t } = useLanguage();
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">{t('로딩 중...')}</div>}>
      <HRContent />
    </Suspense>
  );
}
