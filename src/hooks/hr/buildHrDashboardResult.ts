import { useState, useEffect, useCallback } from "react";
import { isCompanyWideScope, getViewableBranchSet } from "@/utils/permissions";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, query, where, getDocs, updateDoc, doc, serverTimestamp, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useApiClient } from "@/lib/apiClient";
import { toast } from "sonner";
import { PayrollSettings, defaultPayrollSettings } from "@/components/PayrollSettingsModal";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { DEMO_STAFF, DEMO_PAYROLLS } from "@/lib/demoData";

interface HrDashboardResultState { [key: string]: any; }

export function buildHrDashboardResult(state: HrDashboardResultState) {
  const { allStaff, attendanceFilterDate, attendances, branchFilter, canViewAllPayroll, canViewHR, checkedBranches, effectiveBranchFilter, employeeAttStats, expandedBranches, handleCheckIn, handleDownloadPayrollLedger, handleLeave, handlePayroll, handleSavePayday, handleTogglePaid, hrSnapshot, isCheckedIn, isDemoMode, isDirectorOrAbove, isSnapshotLoading, leaveForm, leaveMonth, leaves, ledgerBranch, ledgerEdits, ledgerSelectedMembers, ledgerType, loadAll, loading, myBranch, payStubInitialEdit, payday, payrollFilterMonth, payrollForm, payrollSettings, payrolls, selectedPayroll, setAttendanceFilterDate, setBranchFilter, setCheckedBranches, setLeaveForm, setLeaveMonth, setLedgerBranch, setLedgerEdits, setLedgerSelectedMembers, setLedgerType, setPayStubInitialEdit, setPayday, setPayrollFilterMonth, setPayrollForm, setPayrollSettings, setSelectedPayroll, setShowLeaveForm, setShowLedgerModal, setShowPayStubViewer, setShowPayrollForm, setShowPayrollSettings, showLeaveForm, showLedgerModal, showPayStubViewer, showPayrollForm, showPayrollSettings, switchTab, tab, todayAttendance, todayKST, toggleBranch, uniqueBranches } = state;
  return {
      todayKST,
      todayAttendance,
      isCheckedIn,
      tab,
      switchTab,
      attendances,
      allStaff: isDemoMode && allStaff.length === 0 ? DEMO_STAFF : allStaff,
      payrolls: isDemoMode && payrolls.length === 0 ? DEMO_PAYROLLS : payrolls,
      employeeAttStats,
      leaves,
      hrSnapshot,
      isSnapshotLoading,
      loading: isDemoMode ? false : loading,
  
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
      handleTogglePaid,
      handleSavePayday,
    };
}
