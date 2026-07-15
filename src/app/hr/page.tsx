"use client";

import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useHrDashboard } from '@/hooks/useHrDashboard';
import AttendanceTab from '@/components/hr/AttendanceTab';
import PayrollTab from '@/components/hr/PayrollTab';
import LeaveTab from '@/components/hr/LeaveTab';
import StaffManagement from '@/components/StaffManagement';
import PayrollSettingsModal from '@/components/PayrollSettingsModal';
import PayStubViewer from '@/components/PayStubViewer';
import AlbaFreePayrollModal from '@/components/hr/AlbaFreePayrollModal';
import LeaveRequestModal from '@/components/hr/LeaveRequestModal';
import { Users, Plus, Clock, Lock } from "lucide-react";
import { useAuth } from '@/contexts/AuthContext';

function HRContent() {
  const { appUser } = useAuth();
  const {
    tab,
    switchTab,
    attendances,
    allStaff,
    payrolls,
    employeeAttStats,
    leaves,
    loading,
    checkedBranches,
    setCheckedBranches,
    attendanceFilterDate,
    setAttendanceFilterDate,
    showPayrollForm,
    setShowPayrollForm,
    showLeaveForm,
    setShowLeaveForm,
    showPayrollSettings,
    setShowPayrollSettings,
    showLedgerModal,
    setShowLedgerModal,
    ledgerType,
    setLedgerType,
    ledgerBranch,
    setLedgerBranch,
    ledgerSelectedMembers,
    setLedgerSelectedMembers,
    ledgerEdits,
    setLedgerEdits,
    showPayStubViewer,
    setShowPayStubViewer,
    selectedPayroll,
    setSelectedPayroll,
    payrollSettings,
    setPayrollSettings,
    payrollForm,
    setPayrollForm,
    payStubInitialEdit,
    setPayStubInitialEdit,
    leaveMonth,
    setLeaveMonth,
    leaveForm,
    setLeaveForm,
    payrollFilterMonth,
    setPayrollFilterMonth,
    payday,
    setPayday,
    branchFilter,
    setBranchFilter,
    uniqueBranches,
    expandedBranches,
    canViewHR,
    canViewAllPayroll,
    isDirectorOrAbove,
    myBranch,
    effectiveBranchFilter,
    loadAll,
    toggleBranch,
    handleCheckIn,
    handleDownloadPayrollLedger,
    handlePayroll,
    handleLeave,
  } = useHrDashboard();

  if (!canViewHR) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          이 메뉴를 열람할 권한이 부여되지 않았습니다.<br />최고관리자 또는 부서장에게 권한 설정을 요청하세요.
        </p>
      </div>
    );
  }

  const visibleBranches = effectiveBranchFilter ? [effectiveBranchFilter] : uniqueBranches;

  const todayAttendance = attendances.find(a => {
    const now = new Date();
    const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    return a.date === kst.toISOString().split('T')[0] && a.uid === authCurrentUserUid();
  });
  const isCheckedIn = todayAttendance?.check_in && !todayAttendance?.check_out;

  function authCurrentUserUid() {
    return typeof window !== 'undefined' ? (window as any)._currentUserUid || '' : '';
  }

  return (
    <div className="p-4 md:p-6 w-full max-w-none space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg text-indigo-600">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">인사 및 급여 관리</h1>
            <p className="text-xs text-gray-400 mt-0.5">직원 근태 타임라인, 주휴수당 자동 추천 정산 시스템</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCheckIn}
            className={`px-4 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-1.5 shadow-sm transition-all ${
              isCheckedIn 
                ? 'bg-red-500 hover:bg-red-600 text-white' 
                : 'bg-indigo-600 hover:bg-indigo-700 text-white'
            }`}
          >
            <Clock className="w-4 h-4" />
            {isCheckedIn ? '🔴 퇴근 체크 (Check-out)' : '🟢 출근 체크 (Check-in)'}
          </button>

          {canViewAllPayroll && (
            <>
              <button onClick={() => setShowPayrollSettings(true)} className="px-4 py-2.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-850 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 font-bold rounded-xl text-xs shadow-sm">
                ⚙️ 정산 요율 설정
              </button>
              <button onClick={() => setShowPayrollForm(true)} className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1">
                <Plus className="w-4 h-4" /> 알바/프리 수당
              </button>
            </>
          )}

          {tab === 'leave' && (
            <button onClick={() => setShowLeaveForm(true)} className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1">
              <Plus className="w-4 h-4" /> 휴가 신청
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200 dark:border-neutral-800 gap-2">
        {[
          { id: 'attendance', label: '⏰ 근태 모니터링' },
          { id: 'payroll', label: '💵 급여 및 대장' },
          { id: 'leave', label: '📅 연차 및 휴가' },
          { id: 'staff', label: '👥 임직원 권한' }
        ].map(t => (
          <button
            key={t.id}
            onClick={() => switchTab(t.id)}
            className={`px-4 py-2.5 border-b-2 font-bold text-sm transition-colors ${
              tab === t.id 
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' 
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Contents */}
      {tab === 'attendance' && (
        <AttendanceTab
          attendances={attendances}
          allStaff={allStaff}
          uniqueBranches={uniqueBranches}
          expandedBranches={expandedBranches}
          visibleBranches={visibleBranches}
          attendanceFilterDate={attendanceFilterDate}
          setAttendanceFilterDate={setAttendanceFilterDate}
          branchFilter={branchFilter}
          setBranchFilter={setBranchFilter}
          isDirectorOrAbove={isDirectorOrAbove}
          loading={loading}
          toggleBranch={toggleBranch}
        />
      )}

      {tab === 'payroll' && (
        <PayrollTab
          allStaff={allStaff}
          payrolls={payrolls}
          employeeAttStats={employeeAttStats}
          payrollSettings={payrollSettings}
          payrollFilterMonth={payrollFilterMonth}
          setPayrollFilterMonth={setPayrollFilterMonth}
          payday={payday}
          setPayday={setPayday}
          checkedBranches={checkedBranches}
          setCheckedBranches={setCheckedBranches}
          uniqueBranches={uniqueBranches}
          visibleBranches={visibleBranches}
          expandedBranches={expandedBranches}
          toggleBranch={toggleBranch}
          canViewAllPayroll={canViewAllPayroll}
          handleSavePayday={() => {}}
          handleDownloadPayrollLedger={handleDownloadPayrollLedger}
          handleTogglePaid={() => {}}
          setSelectedPayroll={setSelectedPayroll}
          setPayStubInitialEdit={setPayStubInitialEdit}
          setShowPayStubViewer={setShowPayStubViewer}
        />
      )}

      {tab === 'leave' && (
        <LeaveTab
          leaves={leaves}
          leaveMonth={leaveMonth}
          setLeaveMonth={setLeaveMonth}
          uniqueBranches={uniqueBranches}
          visibleBranches={visibleBranches}
          expandedBranches={expandedBranches}
          toggleBranch={toggleBranch}
          branchFilter={branchFilter}
          setBranchFilter={setBranchFilter}
          isDirectorOrAbove={isDirectorOrAbove}
          effectiveBranchFilter={effectiveBranchFilter}
        />
      )}

      {tab === 'staff' && <StaffManagement />}

      {/* Modals */}
      {showPayrollSettings && (
        <PayrollSettingsModal
          companyCode={appUser?.company_code || ''}
          isOpen={showPayrollSettings}
          onClose={() => setShowPayrollSettings(false)}
          onSaved={(updated) => {
            setPayrollSettings(updated);
            setShowPayrollSettings(false);
            loadAll();
          }}
        />
      )}

      {showPayStubViewer && selectedPayroll && (
        <PayStubViewer
          companyCode={appUser?.company_code || ''}
          settings={payrollSettings}
          isOpen={showPayStubViewer}
          onClose={() => {
            setShowPayStubViewer(false);
            setSelectedPayroll(null);
          }}
          payroll={selectedPayroll}
          initialEditMode={payStubInitialEdit}
          onSaved={loadAll}
        />
      )}

      {/* 알바/프리 수당 모달 */}
      {showPayrollForm && (
        <AlbaFreePayrollModal
          isOpen={showPayrollForm}
          onClose={() => setShowPayrollForm(false)}
          allStaff={allStaff}
          payrollSettings={payrollSettings}
          onSubmit={handlePayroll}
        />
      )}

      {/* 휴가 신청 모달 */}
      {showLeaveForm && (
        <LeaveRequestModal
          isOpen={showLeaveForm}
          onClose={() => setShowLeaveForm(false)}
          onSubmit={handleLeave}
          defaultEmployeeName={appUser?.user_name || ''}
        />
      )}
    </div>
  );
}

export default function HRPage() {
  return (
    <SubscriptionGuard moduleId="hr">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">로딩 중...</div>}>
        <HRContent />
      </Suspense>
    </SubscriptionGuard>
  );
}
