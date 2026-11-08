import { useState, useEffect, useCallback } from "react";
import { isCompanyWideScope, getViewableBranchSet, hasPermission } from "@/utils/permissions";
import { useRouter, useSearchParams, useParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { PayrollSettings, defaultPayrollSettings } from "@/components/PayrollSettingsModal";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { useHrDashboardUiState } from "./hr/useHrDashboardUiState";
import { usePayrollLedgerDownload } from "./hr/usePayrollLedgerDownload";
import { useHrCheckInAction } from "./hr/useHrCheckInAction";
import { useHrDashboardActions } from "./hr/useHrDashboardActions";
import { useHrDashboardLoader } from "./hr/useHrDashboardLoader";
import { buildHrDashboardResult } from "./hr/buildHrDashboardResult";
import { isHqBranch } from "@/lib/branch/isHqBranch";


export const DEFAULT_BRANCH = "본사";

export function useHrDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const lang = (useParams()?.lang as string) || "ko";
  const { appUser, currentViewBranchId, setCurrentViewBranchId } = useAuth();
  const { isDemoMode } = useFeatureFlags();


  const tab = (searchParams.get("tab") as "dashboard" | "attendance" | "payroll" | "leave" | "staff" | "compliance") || "dashboard";
  const switchTab = (t: string) => router.push(`/${lang}/hr?tab=${t}`, { scroll: false });

    const {
    attendances,
    setAttendances,
    allStaff,
    setAllStaff,
    payrolls,
    setPayrolls,
    employeeAttStats,
    setEmployeeAttStats,
    leaves,
    setLeaves,
    loading,
    setLoading,
    checkedBranches,
    setCheckedBranches,
    attendanceFilterDate,
    setAttendanceFilterDate,
    todayKST,
    setTodayKST,
    todayAttendance,
    setTodayAttendance,
  } = useHrDashboardUiState();

useEffect(() => {
    // 1. 클라이언트 마운트 시점에만 KST 날짜 계산 (Hydration 안전)
    const kstDate = new Date(new Date().getTime() + 9 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];
    
    setTodayKST(kstDate);

    // 2. 근태 기록 매핑
    if (attendances && appUser?.uid) {
      const found = attendances.find((a) => a.date === kstDate && a.uid === appUser.uid);
      setTodayAttendance(found || null);
    }
  }, [attendances, appUser?.uid]);

  const isCheckedIn = Boolean(todayAttendance?.check_in && !todayAttendance?.check_out);
  
  const [showPayrollForm, setShowPayrollForm] = useState(false);
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [showPayrollSettings, setShowPayrollSettings] = useState(false);
  const [showLedgerModal, setShowLedgerModal] = useState(false);
  
  const [ledgerType, setLedgerType] = useState<"staff" | "parttime">("staff");
  const [ledgerBranch, setLedgerBranch] = useState("");
  const [ledgerSelectedMembers, setLedgerSelectedMembers] = useState<Record<string, boolean>>({});
  const [ledgerEdits, setLedgerEdits] = useState<Record<string, any>>({});
  
  const [showPayStubViewer, setShowPayStubViewer] = useState(false);
  const [selectedPayroll, setSelectedPayroll] = useState<any>(null);
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings>(defaultPayrollSettings);
  
  const [payrollForm, setPayrollForm] = useState({
    employee_uid: "",
    employee_name: "",
    base_salary: "",
    bonus: "0",
    deduction: "",
    month: new Date().toISOString().slice(0, 7),
    memo: "",
    working_days: "",
    total_working_hours: "",
    wage_rate: "",
    tax_type: "FREELANCER_3_3",
    start_date: "",
    end_date: "",
  });
  
  const [payStubInitialEdit, setPayStubInitialEdit] = useState(false);
  const [leaveMonth, setLeaveMonth] = useState(new Date().toISOString().slice(0, 7));
  const [leaveForm, setLeaveForm] = useState({ employee_name: "", type: "연차", start_date: "", end_date: "", reason: "" });
  const [payrollFilterMonth, setPayrollFilterMonth] = useState(new Date().toISOString().slice(0, 7));
  const [payday, setPayday] = useState("");
  
  const branchFilter = isHqBranch(currentViewBranchId) ? DEFAULT_BRANCH : (currentViewBranchId || "");
  const setBranchFilter = (val: string) => setCurrentViewBranchId(isHqBranch(val) ? "HQ" : (val || null));
  
  const [uniqueBranches, setUniqueBranches] = useState<string[]>([]);
  const [expandedBranches, setExpandedBranches] = useState<Record<string, boolean>>({});

  // 명시적 권한 검사 (Strict === true Validation)
  const canViewHR = hasPermission(appUser, 'canViewHR');
  const canViewAllPayroll = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewAllPayroll === true;
  const isDirectorOrAbove = isCompanyWideScope(appUser?.rank, appUser?.role);
  const myBranch = appUser?.branch || DEFAULT_BRANCH;

  const viewableBranches = getViewableBranchSet(
    appUser?.rank,
    appUser?.role,
    appUser?.branch,
    appUser?.custom_permissions?.allowedBranches
  );

  const effectiveBranchFilter: string[] | null = isDirectorOrAbove
    ? (branchFilter ? [branchFilter] : null)  // 이사 이상: 드롭다운으로 특정 지점 선택 시 그 지점만, 미선택 시 null(전체)
    : (viewableBranches === 'ALL' ? null : Array.from(viewableBranches));

  const { loadAll } = useHrDashboardLoader({
    appUser,
    canViewAllPayroll,
    canViewHR,
    isDirectorOrAbove,
    payday,
    payrollFilterMonth,
    setAllStaff,
    setAttendances,
    setCheckedBranches,
    setEmployeeAttStats,
    setExpandedBranches,
    setLeaves,
    setLoading,
    setPayday,
    setPayrolls,
    setUniqueBranches,
    viewableBranches,
  });

  useEffect(() => { 
    loadAll(); 
    const handleUpdate = () => loadAll();
    window.addEventListener('hr_attendance_updated', handleUpdate);
    return () => window.removeEventListener('hr_attendance_updated', handleUpdate);
  }, [loadAll]);

  const kst = new Date(new Date().getTime() + 9 * 60 * 60 * 1000);
  const targetMonth = payrollFilterMonth || kst.toISOString().slice(0, 7);

  // 급여 스냅숏 자원이 없어 화면에서 준비 중으로 안내한다.
  const hrSnapshot = undefined;
  const isSnapshotLoading = false;

  const toggleBranch = (branch: string) => setExpandedBranches(prev => ({ ...prev, [branch]: prev[branch] !== false ? false : true }));  const { handleCheckIn } = useHrCheckInAction({ appUser, attendances, loadAll, setLoading });  const { handleDownloadPayrollLedger } = usePayrollLedgerDownload({
    allStaff,
    checkedBranches,
    employeeAttStats,
    payrollFilterMonth,
    payrollSettings,
    payrolls,
  });  const { handlePayroll, handleLeave, handleTogglePaid, handleSavePayday } = useHrDashboardActions({ appUser, loadAll, setPayday });  return buildHrDashboardResult({ allStaff, attendanceFilterDate, attendances, branchFilter, canViewAllPayroll, canViewHR, checkedBranches, effectiveBranchFilter, employeeAttStats, expandedBranches, handleCheckIn, handleDownloadPayrollLedger, handleLeave, handlePayroll, handleSavePayday, handleTogglePaid, hrSnapshot, isCheckedIn, isDemoMode, isDirectorOrAbove, isSnapshotLoading, leaveForm, leaveMonth, leaves, ledgerBranch, ledgerEdits, ledgerSelectedMembers, ledgerType, loadAll, loading, myBranch, payStubInitialEdit, payday, payrollFilterMonth, payrollForm, payrollSettings, payrolls, selectedPayroll, setAttendanceFilterDate, setBranchFilter, setCheckedBranches, setLeaveForm, setLeaveMonth, setLedgerBranch, setLedgerEdits, setLedgerSelectedMembers, setLedgerType, setPayStubInitialEdit, setPayday, setPayrollFilterMonth, setPayrollForm, setPayrollSettings, setSelectedPayroll, setShowLeaveForm, setShowLedgerModal, setShowPayStubViewer, setShowPayrollForm, setShowPayrollSettings, showLeaveForm, showLedgerModal, showPayStubViewer, showPayrollForm, showPayrollSettings, switchTab, tab, todayAttendance, todayKST, toggleBranch, uniqueBranches });
}
