"use client";

import React, { Suspense, useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useHrDashboard } from '@/hooks/useHrDashboard';
import { useEducationCompliances } from '@/hooks/useEducationCompliances';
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
  
  // [보완 2] OCR 대용량 파일 전송 제한 및 신입사원 교육 예약 컴플라이언스 훅 연동
  const { registerNewHireEducation, validateOcrCertificate, isSubmitting, error: complianceError, safetyAlerts, requiredCourses } = useEducationCompliances(
    appUser?.company_code ? 50 : 0, // 가상 근로자 수 전달
    []
  );

  const [employeeId, setEmployeeId] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [dutyAssignmentDate, setDutyAssignmentDate] = useState(
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [ocrResult, setOcrResult] = useState<string>("");

  const handleOcrVerification = async () => {
    if (!selectedFile) return;
    
    // [보완 2] OCR 대용량 파일 전송 제한 (2MB) 클라이언트 체크
    if (selectedFile.size > 2 * 1024 * 1024) {
      alert("Payload Too Large: 업로드 파일 크기는 최대 2MB 이하만 허용됩니다.");
      return;
    }

    setOcrResult("Processing OCR validation...");
    try {
      const isValid = await validateOcrCertificate(selectedFile);
      setOcrResult(isValid ? "OCR 검증 성공: 유효한 2026 개정 이수증입니다." : "OCR 검증 실패: 유효하지 않은 항목이 있습니다.");
    } catch (err: any) {
      setOcrResult("OCR 연동 에러: " + err.message);
    }
  };

  const handleComplianceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId || !employeeName || !dutyAssignmentDate) {
      alert("직원 ID, 이름 및 배치 예정일을 모두 입력해 주세요.");
      return;
    }
    try {
      const response = await registerNewHireEducation({
        employeeId,
        name: employeeName,
        dutyAssignmentDate
      });
      if (response.success) {
        alert(`신입사원(${employeeName})이 등록되었으며, 안전보건교육 마감일(${response.safetyDeadline})이 자동으로 스케줄링되었습니다.`);
        setEmployeeId("");
        setEmployeeName("");
        setDutyAssignmentDate(new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
      }
    } catch (err: any) {
      console.error("인사 교육 연동 실패:", err);
      alert("등록 실패: " + err.message);
    }
  };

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
          { id: 'staff', label: '👥 임직원 권한' },
          { id: 'compliance', label: '🛡️ 채용/교육 컴플라이언스' }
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

      {tab === 'compliance' && (
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-6">
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-1">🛡️ 인사 채용 교육 컴플라이언스</h2>
            <p className="text-xs text-gray-400">산업안전보건법 제29조 및 개인정보 보호법 제21조 규정 준수 통제 패널</p>
          </div>

          {safetyAlerts.length > 0 && (
            <div className="p-4 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 rounded-xl space-y-2">
              <h3 className="text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-1.5">
                ⚠️ 법정 의무교육 기한 미이수 임박 경고
              </h3>
              {safetyAlerts.map((alertText, idx) => (
                <p key={idx} className="text-[11px] text-red-500 dark:text-red-400 leading-relaxed">{alertText}</p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 신입사원 등록 및 자동 스케줄러 */}
            <form onSubmit={handleComplianceSubmit} className="space-y-4">
              <h3 className="text-sm font-bold text-gray-800 dark:text-neutral-200 border-b pb-2">신규 입사자 등록 & 안전보건교육 자동 편성</h3>
              
              <div>
                <label className="block text-xs font-semibold text-gray-500 dark:text-neutral-400 mb-1">임직원 사번 (Employee ID)</label>
                <input
                  type="text"
                  placeholder="예: EMP20260715"
                  className="w-full text-xs p-2.5 rounded-lg border border-gray-300 dark:border-neutral-800 bg-transparent text-gray-900 dark:text-white"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 dark:text-neutral-400 mb-1">성명 (Employee Name)</label>
                <input
                  type="text"
                  placeholder="예: 홍길동"
                  className="w-full text-xs p-2.5 rounded-lg border border-gray-300 dark:border-neutral-800 bg-transparent text-gray-905 dark:text-white"
                  value={employeeName}
                  onChange={(e) => setEmployeeName(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 dark:text-neutral-400 mb-1">직무 배치 예정일 (Duty Assignment Date)</label>
                <input
                  type="date"
                  className="w-full text-xs p-2.5 rounded-lg border border-gray-300 dark:border-neutral-800 bg-transparent text-gray-905 dark:text-white"
                  value={dutyAssignmentDate}
                  onChange={(e) => setDutyAssignmentDate(e.target.value)}
                />
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition"
              >
                {isSubmitting ? "처리 중..." : "사원 등록 및 필수 교육 스케줄러 기동"}
              </button>
            </form>

            {/* OCR 증명 서류 검증 */}
            <div className="space-y-4 border-t lg:border-t-0 lg:border-l lg:pl-6 border-gray-200 dark:border-neutral-800">
              <h3 className="text-sm font-bold text-gray-800 dark:text-neutral-200 border-b pb-2">OCR 외부 교육 수료증 검증 (2MB 한도)</h3>
              
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-gray-500 dark:text-neutral-400">이수증 파일 업로드</label>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-gray-550 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                />
                <p className="text-[10px] text-gray-400">※ Vercel 서버리스 페이로드 제약에 따라 최대 2MB 파일 크기 이하만 허용됩니다.</p>
              </div>

              <button
                onClick={handleOcrVerification}
                disabled={isSubmitting || !selectedFile}
                className="w-full py-2.5 px-4 border border-indigo-300 rounded-lg text-xs font-bold text-indigo-700 dark:text-indigo-400 bg-white dark:bg-neutral-850 hover:bg-indigo-50 dark:hover:bg-neutral-800 transition disabled:opacity-50"
              >
                수료증 OCR 대사 검증 실행
              </button>

              {ocrResult && (
                <div className="p-3 bg-neutral-50 dark:bg-neutral-850/50 rounded-lg">
                  <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">{ocrResult}</p>
                </div>
              )}

              {complianceError && (
                <div className="p-3 bg-red-50 dark:bg-red-950/20 rounded-lg">
                  <p className="text-xs font-semibold text-red-600 dark:text-red-400">{complianceError}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}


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
