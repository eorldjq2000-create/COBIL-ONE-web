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


export const DEFAULT_BRANCH = "본사";

export function useHrDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { appUser, currentViewBranchId, setCurrentViewBranchId } = useAuth();
  const apiFetch = useApiClient();
  const { isDemoMode } = useFeatureFlags();


  const tab = (searchParams.get("tab") as "dashboard" | "attendance" | "payroll" | "leave" | "staff" | "compliance") || "dashboard";
  const switchTab = (t: string) => router.push(`/hr?tab=${t}`, { scroll: false });

  const [attendances, setAttendances] = useState<any[]>([]);
  const [allStaff, setAllStaff] = useState<any[]>([]);
  const [payrolls, setPayrolls] = useState<any[]>([]);
  const [employeeAttStats, setEmployeeAttStats] = useState<Record<string, any>>({});
  const [leaves, setLeaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [checkedBranches, setCheckedBranches] = useState<string[]>([]);
  const [attendanceFilterDate, setAttendanceFilterDate] = useState(
    new Date(new Date().getTime() + 9 * 60 * 60 * 1000).toISOString().split("T")[0]
  );
  
  const [todayKST, setTodayKST] = useState<string>("");
  const [todayAttendance, setTodayAttendance] = useState<any | null>(null);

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
  
  const branchFilter = currentViewBranchId === "HQ" ? DEFAULT_BRANCH : (currentViewBranchId || "");
  const setBranchFilter = (val: string) => setCurrentViewBranchId(val === DEFAULT_BRANCH ? "HQ" : (val || null));
  
  const [uniqueBranches, setUniqueBranches] = useState<string[]>([]);
  const [expandedBranches, setExpandedBranches] = useState<Record<string, boolean>>({});

  // 명시적 권한 검사 (Strict === true Validation)
  const canViewHR = appUser?.role === "master" || appUser?.role === "admin" || appUser?.custom_permissions?.canViewHR === true;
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

  // Load Settings
  useEffect(() => {
    if (!appUser?.company_code) return;
    const loadSettings = async () => {
      try {
        const d = await getDoc(doc(db, "Companies", appUser.company_code, "Settings", "Payroll"));
        if (d.exists()) {
          setPayrollSettings({ ...defaultPayrollSettings, ...d.data() });
        }
      } catch (e) {}
    };
    loadSettings();
  }, [appUser?.company_code]);

  const loadAll = useCallback(async () => {
    if (!appUser?.company_code || !appUser?.uid) return;
    setLoading(true);
    try {
      const cc = appUser.company_code;
      const kst = new Date(new Date().getTime() + 9 * 60 * 60 * 1000);
      const targetMonth = payrollFilterMonth || kst.toISOString().slice(0, 7);
      const startDay = targetMonth + "-01";
      const endDay = targetMonth + "-31";
      
      const apiPromise = (async () => {
        try {
          const res = await apiFetch("/api/companies/branches");
          if (res.ok) {
            const data = await res.json();
            return {
              hrSettingsData: { branches: data.branches, branch_codes: data.branch_codes, payday: data.payday || "" },
              usersData: data.staff || []
            };
          }
        } catch (err) {
          console.error("Parallel API Fetch error:", err);
        }
        return { hrSettingsData: {}, usersData: [] };
      })();

      // 권한 여부에 따른 1차 Firestore DB 쿼리 원천 격리 (Security Query Isolation)
      let attQuery = query(collection(db, "Companies", cc, "Attendance"), where("date", ">=", startDay), where("date", "<=", endDay));
      if (!isDirectorOrAbove && viewableBranches !== 'ALL') {
        const branchList = Array.from(viewableBranches);
        if (branchList.length > 0) {
          attQuery = query(attQuery, where("branch", "in", branchList.slice(0, 10)));
        }
      }

      const payQuery = canViewAllPayroll
        ? query(collection(db, "Companies", cc, "Payrolls"), where("month", "==", targetMonth))
        : query(collection(db, "Companies", cc, "Payrolls"), where("employee_uid", "==", appUser.uid), where("month", "==", targetMonth));

      const leaveQuery = canViewHR
        ? query(collection(db, "Companies", cc, "LeaveRequests"), where("start_date", ">=", startDay), where("start_date", "<=", endDay))
        : query(collection(db, "Companies", cc, "LeaveRequests"), where("uid", "==", appUser.uid), where("start_date", ">=", startDay), where("start_date", "<=", endDay));

      const [attSnap, paySnap, leaveSnap, apiResult] = await Promise.all([
        getDocs(attQuery),
        getDocs(payQuery),
        getDocs(leaveQuery),
        apiPromise
      ]);

      const hrSettingsData = apiResult.hrSettingsData;
      const usersData = apiResult.usersData;

      const bMap: Record<string, string> = {};
      const rMap: Record<string, string> = {};
      const wMap: Record<string, string> = {};
      const branches = new Set<string>();
      branches.add(DEFAULT_BRANCH);

      if (hrSettingsData.branches) {
        hrSettingsData.branches.forEach((b: string) => branches.add(b));
      }

      usersData.forEach(u => {
        const uBranch = u.branch || DEFAULT_BRANCH;
        bMap[u.uid] = uBranch;
        bMap[u.user_name] = uBranch;
        branches.add(uBranch);
        const rank = u.role === "master" ? "대표" : (u.rank || "사원");
        rMap[u.uid] = rank;
        rMap[u.user_name] = rank;
        const workType = u.work_type || "근무자";
        wMap[u.uid] = workType;
        wMap[u.user_name] = workType;
      });

      const allBranches = Array.from(branches);
      setUniqueBranches(allBranches);
      setCheckedBranches(allBranches);
      setExpandedBranches(prev => {
        const next = { ...prev };
        allBranches.forEach(b => { if (next[b] === undefined) next[b] = true; });
        return next;
      });

      const attachBranch = (d: any) => ({
        ...d,
        branch: bMap[d.uid] || bMap[d.employee_name] || bMap[d.user_name] || DEFAULT_BRANCH,
        rank: rMap[d.uid] || rMap[d.employee_name] || rMap[d.user_name] || "사원",
        work_type: wMap[d.uid] || wMap[d.employee_name] || wMap[d.user_name] || "근무자"
      });
      const sortDesc = (arr: any[]) => arr.sort((a, b) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));

      setAttendances(sortDesc(attSnap.docs.map(d => attachBranch({ id: d.id, ...d.data() }))));
      
      const mappedStaff = usersData.map(attachBranch);
      setAllStaff(mappedStaff);

      // Attendance calculations
      const attRecords = attSnap.docs.map(d => d.data());
      const statsMap: Record<string, any> = {};
      
      mappedStaff.forEach(staff => {
        const staffRecords = attRecords.filter(r => {
          if (staff.uid && r.uid) return r.uid === staff.uid;
          const empName = (r.employee_name || r.user_name || r.name || "").trim();
          return empName === (staff.user_name || staff.name || "").trim();
        });

        let workingDays = 0;
        let totalWorkingHours = 0;
        let nightHours = 0;
        let holidayHours = 0;
        const weeklyHours: Record<string, number> = {};
        let dailyOvertimeTotal = 0;

        staffRecords.forEach(r => {
          if (!r.check_in) return;
          workingDays++;
          if (!r.check_out) return;
          
          const [inH, inM] = r.check_in.split(":").map(Number);
          const [outH, outM] = r.check_out.split(":").map(Number);
          
          let durationMinutes = (outH * 60 + outM) - (inH * 60 + inM);
          if (durationMinutes < 0) durationMinutes += 24 * 60;
          
          let breakMinutes = 0;
          if (durationMinutes >= 9 * 60) {
            breakMinutes = 60;
          } else if (durationMinutes >= 4.5 * 60) {
            breakMinutes = 30;
          }
          
          let hours = (durationMinutes - breakMinutes) / 60;
          totalWorkingHours += hours;
          
          const d = new Date(r.date);
          const dayOfWeek = d.getDay();
          
          const dCpy = new Date(d);
          dCpy.setHours(0, 0, 0, 0);
          dCpy.setDate(dCpy.getDate() + 3 - (dCpy.getDay() + 6) % 7);
          const week1 = new Date(dCpy.getFullYear(), 0, 4);
          const weekNum = 1 + Math.round(((dCpy.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
          const weekStr = dCpy.getFullYear() + "-W" + weekNum;
          
          if (!weeklyHours[weekStr]) weeklyHours[weekStr] = 0;
          
          const startMin = inH * 60 + inM;
          const endMin = startMin + durationMinutes;
          
          const getOverlap = (s1: number, e1: number, s2: number, e2: number) => Math.max(0, Math.min(e1, e2) - Math.max(s1, s2));
          let nightMins = getOverlap(startMin, endMin, 1320, 1800) + getOverlap(startMin, endMin, 0, 360);
          
          if (nightMins > 0) nightHours += nightMins / 60;
          
          if (dayOfWeek === 0) {
            holidayHours += hours;
          } else {
            let dailyReg = hours;
            if (hours > 8) {
              dailyOvertimeTotal += (hours - 8);
              dailyReg = 8;
            }
            weeklyHours[weekStr] += dailyReg;
          }
        });

        let weeklyOvertimeTotal = 0;
        Object.values(weeklyHours).forEach(regHours => {
          if (regHours > 40) weeklyOvertimeTotal += (regHours - 40);
        });

        statsMap[staff.uid] = {
          workingDays,
          totalWorkingHours: Number(totalWorkingHours.toFixed(1)),
          overtimeHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)),
          extendedHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)),
          nightHours: Number(nightHours.toFixed(1)),
          holidayHours: Number(holidayHours.toFixed(1))
        };
      });
      setEmployeeAttStats(statsMap);

      const allPayrolls = paySnap.docs.map(d => attachBranch({ id: d.id, ...d.data() }));
      setPayrolls(sortDesc(canViewAllPayroll ? allPayrolls : allPayrolls.filter(p => p.employee_name === (appUser as any).name || p.employee_name === appUser.user_name)));

      setLeaves(sortDesc(leaveSnap.docs.map(d => attachBranch({ id: d.id, ...d.data() }))));

      if (hrSettingsData.payday) setPayday(hrSettingsData.payday);
    } catch (e) {
      console.error(e);
      toast.error("데이터 로드 실패");
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code, appUser?.uid, appUser?.user_name, (appUser as any)?.name, canViewAllPayroll, payrollFilterMonth]);

  useEffect(() => { 
    loadAll(); 
    const handleUpdate = () => loadAll();
    window.addEventListener('hr_attendance_updated', handleUpdate);
    return () => window.removeEventListener('hr_attendance_updated', handleUpdate);
  }, [loadAll]);

  const kst = new Date(new Date().getTime() + 9 * 60 * 60 * 1000);
  const targetMonth = payrollFilterMonth || kst.toISOString().slice(0, 7);

  // TanStack Query: Fetch HR Snapshot for the selected month
  const { data: hrSnapshot, isLoading: isSnapshotLoading } = useQuery({
    queryKey: ['hrSnapshot', appUser?.company_code, targetMonth],
    queryFn: async () => {
      if (!appUser?.company_code) return null;
      const snap = await getDoc(doc(db, "Companies", appUser.company_code, "hr_snapshots", targetMonth));
      return snap.exists() ? snap.data() : null;
    },
    enabled: !!appUser?.company_code,
    staleTime: 5 * 60 * 1000, // 5 minutes cache
  });

  const toggleBranch = (branch: string) => setExpandedBranches(prev => ({ ...prev, [branch]: prev[branch] !== false ? false : true }));

  const handleCheckIn = async () => {
    if (!appUser?.company_code) return;
    const existing = attendances.find(a => a.uid === appUser.uid && !a.check_out);
    
    if (existing) {
      if (!window.confirm("퇴근 처리하시겠습니까?")) return;
    } else {
      if (!window.confirm("출근 처리하시겠습니까?")) return;
    }

    try {
      const res = await apiFetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee_name: appUser.user_name || "직원",
        })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "근태 처리 실패");
      }
      toast.success(existing ? "퇴근 처리 완료" : "출근 처리 완료");
      window.dispatchEvent(new Event('hr_attendance_updated'));
    } catch (err: any) {
      console.error("[HR_CHECKIN_ERROR]", err);
      toast.error(err.message || "근태 처리 중 오류가 발생했습니다.");
    }
    loadAll();
  };

  const handleDownloadPayrollLedger = async () => {
    const XLSX = await import("xlsx");
    const kst = new Date(new Date().getTime() + 9 * 60 * 60 * 1000);
    const targetMonth = payrollFilterMonth || kst.toISOString().slice(0, 7);
    const ledgerData: any[] = [];
    ledgerData.push([targetMonth + " 귀속 급여대장 (지점 통합)"]);
    ledgerData.push([]);
    ledgerData.push(["이름", "지점", "직종", "직급", "기본급", "성과/수당", "공제액", "실수령액", "지급상태", "비고"]);
    
    const activeStaff = allStaff.filter(s => {
      const hasSaved = payrolls.some(p => p.month === targetMonth && (p.employee_uid === s.uid || p.employee_name === (s.user_name || s.name)));
      return s.work_type !== "퇴직자" || hasSaved;
    });

    const rows = activeStaff.map(staff => {
      const saved = payrolls.find(p => p.month === targetMonth && (p.employee_uid === staff.uid || p.employee_name === (staff.user_name || staff.name)));
      if (saved) return saved;

      const pastPayrolls = payrolls.filter(p => p.employee_name === (staff.user_name || staff.name));
      const defaultBase = pastPayrolls.length > 0 ? Number(pastPayrolls[0].base_salary) : 2100000;
      const stats = employeeAttStats[staff.uid] || { overtimeHours: 0, extendedHours: 0, nightHours: 0, holidayHours: 0 };
      
      const mult = payrollSettings.isFiveOrMore !== false ? 1.5 : 1.0;
      const nightMult = payrollSettings.isFiveOrMore !== false ? 0.5 : 0;
      const hourlyWage = Math.floor(defaultBase / 209);
      
      const calculatedBonus = Math.floor(
        (stats.overtimeHours * hourlyWage * mult) +
        (stats.extendedHours * hourlyWage * mult) +
        (stats.nightHours * hourlyWage * nightMult) +
        (stats.holidayHours * hourlyWage * mult)
      );
      
      const taxable = defaultBase + calculatedBonus;
      const settings = payrollSettings || defaultPayrollSettings;
      const pension = Math.floor(taxable * ((settings.nationalPension || 4.5) / 100) / 10) * 10;
      const health = Math.floor(taxable * ((settings.healthInsurance || 3.545) / 100) / 10) * 10;
      const longTermCare = Math.floor(health * ((settings.longTermCare || 12.95) / 100) / 10) * 10;
      const employment = Math.floor(taxable * ((settings.employmentInsurance || 0.9) / 100) / 10) * 10;
      const incomeTax = Math.floor(taxable * ((settings.incomeTaxRate || 3.0) / 100) / 10) * 10;
      const localTax = Math.floor(incomeTax * ((settings.localTaxRate || 10.0) / 100) / 10) * 10;
      const totalDeduction = pension + health + longTermCare + employment + incomeTax + localTax;

      return {
        employee_name: staff.user_name || staff.name,
        branch: staff.branch || DEFAULT_BRANCH,
        work_type: staff.work_type || "근무자",
        rank: staff.rank || "사원",
        base_salary: defaultBase,
        bonus: calculatedBonus,
        deduction: totalDeduction,
        net_pay: taxable - totalDeduction,
        status: "UNPAID",
        memo: "미지정"
      };
    });

    const filteredRows = rows.filter(r => checkedBranches.includes(r.branch));

    filteredRows.forEach(r => {
      ledgerData.push([
        r.employee_name,
        r.branch,
        r.work_type,
        r.rank,
        r.base_salary,
        r.bonus,
        r.deduction,
        r.net_pay,
        r.status === "PAID" ? "지급완료" : "미지급",
        r.memo || ""
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(ledgerData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "급여대장");
    XLSX.writeFile(wb, "급여대장_" + targetMonth + ".xlsx");
    toast.success("급여대장 엑셀 파일이 저장되었습니다.");
  };

  const handlePayroll = async (payrollData: any) => {
    if (!appUser?.company_code) return;
    try {
      const res = await apiFetch('/api/hr/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payrollData)
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '급여 등록 실패');
      }
      toast.success('급여 명세서가 작성되었습니다.');
      loadAll();
    } catch (err: any) {
      console.error('[PAYROLL_ERROR]', err);
      toast.error(err.message || '급여 등록 중 오류가 발생했습니다.');
    }
  };

  const handleLeave = async (leaveData: any) => {
    if (!appUser?.company_code) return;
    try {
      const res = await apiFetch('/api/hr/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(leaveData)
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '휴가 신청 실패');
      }
      toast.success('휴가 신청이 완료되었습니다.');
      loadAll();
    } catch (err: any) {
      console.error('[LEAVE_ERROR]', err);
      toast.error(err.message || '휴가 신청 중 오류가 발생했습니다.');
    }
  };

  const handleTogglePaid = async (payrollId: string, currentStatus: string) => {
    try {
      const newStatus = currentStatus === "PAID" ? "UNPAID" : "PAID";
      const res = await apiFetch("/api/hr/payroll", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payrollId, status: newStatus }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "지급 상태 변경 실패");
      }
      toast.success("지급 상태가 변경되었습니다.");
      await loadAll();
    } catch (err: any) {
      console.error("[TOGGLE_PAID_ERROR]", err);
      toast.error(err.message || "지급 상태 변경 중 오류가 발생했습니다.");
    }
  };

  const handleSavePayday = async (newPayday: string) => {
    try {
      const res = await apiFetch("/api/companies/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_payday", payday: newPayday }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "급여일 저장 실패");
      }
      toast.success("급여일이 저장되었습니다.");
      setPayday(newPayday);
    } catch (err: any) {
      console.error("[SAVE_PAYDAY_ERROR]", err);
      toast.error(err.message || "급여일 저장 중 오류가 발생했습니다.");
    }
  };

  return {
    todayKST,
    todayAttendance,
    isCheckedIn,
    tab,
    switchTab,
    attendances,
    allStaff:  isDemoMode ? [...DEMO_STAFF, ...allStaff] : allStaff,
    payrolls:  isDemoMode ? [...DEMO_PAYROLLS, ...payrolls] : payrolls,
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
