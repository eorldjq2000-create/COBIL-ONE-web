"use client";

import React, { Suspense } from "react";
import { useRouter } from "next/navigation";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import StaffManagement from "@/components/StaffManagement";
import PayrollSettingsModal from "@/components/PayrollSettingsModal";
import PayStubViewer from "@/components/PayStubViewer";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useHrDashboard } from "@/hooks/useHrDashboard";

import { HrAccessDenied } from "@/components/hr/HrAccessDenied";
import { HrHeader } from "@/components/hr/HrHeader";
import { HrKpiCards } from "@/components/hr/HrKpiCards";
import { HrAttendanceBanner } from "@/components/hr/HrAttendanceBanner";
import { HrTabNavigation } from "@/components/hr/HrTabNavigation";
import AttendanceTab from "@/components/hr/AttendanceTab";
import { HrAttendanceTab } from "@/components/hr/HrAttendanceTab";
import { HrPayrollTab } from "@/components/hr/HrPayrollTab";
import { HrLeaveTab } from "@/components/hr/HrLeaveTab";
import { HrPayrollFormModal } from "@/components/hr/HrPayrollFormModal";
import { HrLeaveFormModal } from "@/components/hr/HrLeaveFormModal";
import { HrDashboardTab } from "@/components/hr/HrDashboardTab";

import Footer from "@/components/Footer";
import RecruitingPage from "@/app/[lang]/hr/recruiting/page";
import RecruitingAuditLogsPage from "@/app/[lang]/hr/recruiting/logs/page";
import ContractsPage from "@/app/[lang]/hr/contracts/page";
import EvaluationPage from "@/app/[lang]/hr/evaluation/page";
import InsurancesPage from "@/app/[lang]/hr/insurances/page";
import EducationComplianceWidget from "@/components/hr/EducationComplianceWidget";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";

function HRContent() {
  const router = useRouter();
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const hr = useHrDashboard();

  const { todayKST, todayAttendance, isCheckedIn } = hr;

  if (appUser && !hr.canViewHR) {
    return <HrAccessDenied />;
  }

  const visibleBranches = hr.effectiveBranchFilter ? [hr.effectiveBranchFilter] : hr.uniqueBranches;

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
        {/* Frame 1: 인사 종합 대시보드 */}
        <section 
          id="hr-dashboard" 
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
            <HrHeader
              tab={hr.tab}
              isCheckedIn={isCheckedIn}
              canViewAllPayroll={Boolean(hr.canViewAllPayroll)}
              onCheckIn={hr.handleCheckIn}
              onOpenPayrollSettings={() => hr.setShowPayrollSettings(true)}
              onOpenPayrollForm={() => hr.setShowPayrollForm(true)}
              onOpenLeaveForm={() => hr.setShowLeaveForm(true)}
            />
            <HrKpiCards
              allStaff={hr.allStaff}
              attendances={hr.attendances}
              leaves={hr.leaves}
              payday={hr.payday}
              todayKST={todayKST}
            />
            <HrAttendanceBanner todayAttendance={todayAttendance} isCheckedIn={isCheckedIn} />
            <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />
            <HrDashboardTab
              allStaff={hr.allStaff}
              attendances={hr.attendances}
              leaves={hr.leaves}
              payrolls={hr.payrolls}
              todayKST={todayKST}
              onSwitchTab={hr.switchTab}
              payrollFilterMonth={hr.payrollFilterMonth}
              setPayrollFilterMonth={hr.setPayrollFilterMonth}
              hrSnapshot={hr.hrSnapshot}
              isSnapshotLoading={hr.isSnapshotLoading}
              loading={hr.loading}
            />
            <div className="h-[200px] shrink-0 w-full" />
        </main>
        </section>

        {/* Frame 2: 근태 기록 */}
        <section 
          id="hr-attendance" 
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
            <AttendanceTab
              attendances={hr.attendances}
              allStaff={hr.allStaff}
              loading={hr.loading}
              attendanceFilterDate={hr.attendanceFilterDate}
              setAttendanceFilterDate={hr.setAttendanceFilterDate}
              branchFilter={hr.branchFilter}
              setBranchFilter={hr.setBranchFilter}
              uniqueBranches={hr.uniqueBranches}
              visibleBranches={visibleBranches}
              expandedBranches={hr.expandedBranches}
              toggleBranch={hr.toggleBranch}
              isDirectorOrAbove={Boolean(hr.isDirectorOrAbove)}
            />

            {/* 52시간제 준수 통계 리포트 서브 섹션 */}
            <div className="pt-6 border-t border-gray-200 dark:border-neutral-800">
              <div className="mb-4">
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <span className="p-1 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 rounded">📊</span>
                  {t('52시간제 준수 통계 리포트')}
                </h3>
                <p className="text-xs text-gray-400 mt-0.5">{t('전사 근로시간 및 스케줄링 시각화 리포트입니다.')}</p>
              </div>
              <HrAttendanceTab
                attendances={hr.attendances}
                allStaff={hr.allStaff}
                loading={hr.loading}
                attendanceFilterDate={hr.attendanceFilterDate}
                setAttendanceFilterDate={hr.setAttendanceFilterDate}
                branchFilter={hr.branchFilter}
                setBranchFilter={hr.setBranchFilter}
                uniqueBranches={hr.uniqueBranches}
                visibleBranches={visibleBranches}
                expandedBranches={hr.expandedBranches}
                toggleBranch={hr.toggleBranch}
                isDirectorOrAbove={Boolean(hr.isDirectorOrAbove)}
              />
            </div>
            <div className="h-[200px] shrink-0 w-full" />
        </main>
        </section>

        {/* Frame 3: 급여 관리 */}
        <section 
          id="hr-payroll" 
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
            <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />
            <HrPayrollTab
              payrolls={hr.payrolls}
              loading={hr.loading}
              payday={hr.payday}
              setPayday={hr.setPayday}
              payrollFilterMonth={hr.payrollFilterMonth}
              setPayrollFilterMonth={hr.setPayrollFilterMonth}
              branchFilter={hr.branchFilter}
              setBranchFilter={hr.setBranchFilter}
              uniqueBranches={hr.uniqueBranches}
              visibleBranches={visibleBranches}
              expandedBranches={hr.expandedBranches}
              toggleBranch={hr.toggleBranch}
              canViewAllPayroll={Boolean(hr.canViewAllPayroll)}
              isDirectorOrAbove={Boolean(hr.isDirectorOrAbove)}
              allStaff={hr.allStaff}
              payrollSettings={hr.payrollSettings}
              onSubmitPayroll={hr.handlePayroll}
              onSelectPayroll={(p) => {
                hr.setSelectedPayroll(p);
                hr.setShowPayStubViewer(true);
              }}
              onTogglePaid={async (id, status) => {
                await hr.loadAll();
              }}
              onSavePayday={() => {}}
            />
            <div className="h-[200px] shrink-0 w-full" />
        </main>
        </section>

        {/* Frame 4: 휴가 관리 */}
        <section 
          id="hr-leave" 
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
            <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />
            <HrLeaveTab
              leaves={hr.leaves}
              leaveMonth={hr.leaveMonth}
              setLeaveMonth={hr.setLeaveMonth}
              branchFilter={hr.branchFilter}
              setBranchFilter={hr.setBranchFilter}
              uniqueBranches={hr.uniqueBranches}
              visibleBranches={visibleBranches}
              effectiveBranchFilter={hr.effectiveBranchFilter}
              expandedBranches={hr.expandedBranches}
              toggleBranch={hr.toggleBranch}
              isDirectorOrAbove={Boolean(hr.isDirectorOrAbove)}
            />
            <div className="h-[200px] shrink-0 w-full" />
        </main>
        </section>

        {/* Frame 5: 직원 관리 */}
        <section 
          id="hr-staff" 
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
            <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />
            <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-2 shadow-sm">
              <StaffManagement />
            </div>
            <div className="h-[200px] shrink-0 w-full" />
        </main>
        </section>

        {/* Frame 6: 채용교육 컴플라이언스 */}
        <section 
          id="hr-recruiting" 
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar pt-4">
            <RecruitingPage />
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        {/* Frame 7: 감사 로그 */}
        <section 
          id="hr-recruiting-logs" 
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar pt-4">
            <RecruitingAuditLogsPage />
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        {/* Frame 8: 근로계약서 */}
        <section 
          id="hr-contracts" 
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar pt-4">
            <ContractsPage />
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        {/* Frame 9: 인사 평가 */}
        <section 
          id="hr-evaluation" 
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar pt-4">
            <EvaluationPage />
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        {/* Frame 10: 4대 보험 */}
        <section 
          id="hr-insurances" 
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar pt-4">
            <InsurancesPage />
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        
        {/* Frame: 법정 교육 컴플라이언스 */}
        <section 
          id="hr-compliance" 
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar p-4 md:p-8">
            <EducationComplianceWidget />
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>
  
        {/* 푸터 슬라이드 */}
        <section 
          id="hr-footer"
          className="w-full shrink-0 bg-gray-900"
          style={{ scrollSnapAlign: "end" }}
        >
          <Footer />
        </section>
      </SnapScrollContainer>

      {/* 팝업 모달 분리 */}
      <HrPayrollFormModal
        isOpen={hr.showPayrollForm}
        onClose={() => hr.setShowPayrollForm(false)}
        onSubmit={hr.handlePayroll}
        payrollForm={hr.payrollForm}
        setPayrollForm={hr.setPayrollForm}
      />

      <HrLeaveFormModal
        isOpen={hr.showLeaveForm}
        onClose={() => hr.setShowLeaveForm(false)}
        onSubmit={hr.handleLeave}
        leaveForm={hr.leaveForm}
        setLeaveForm={hr.setLeaveForm}
      />

      <PayrollSettingsModal
        companyCode={appUser?.company_code || ""}
        isOpen={hr.showPayrollSettings}
        onClose={() => hr.setShowPayrollSettings(false)}
        onSaved={hr.setPayrollSettings}
      />

      <PayStubViewer
        company_code={appUser?.company_code || ""}
        payroll={hr.selectedPayroll}
        settings={hr.payrollSettings}
        isOpen={hr.showPayStubViewer}
        onClose={() => hr.setShowPayStubViewer(false)}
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
