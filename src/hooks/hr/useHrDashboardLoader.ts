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
import { logPiiView } from "@/lib/audit/accessBeacon";
export const DEFAULT_BRANCH = "본사";
interface UseHrDashboardLoaderParams { [key: string]: any; }
export function useHrDashboardLoader(params: UseHrDashboardLoaderParams) {
  const { apiFetch, appUser, canViewAllPayroll, canViewHR, isDirectorOrAbove, payday, payrollFilterMonth, setAllStaff, setAttendances, setCheckedBranches, setEmployeeAttStats, setExpandedBranches, setLeaves, setLoading, setPayday, setPayrolls, setUniqueBranches, viewableBranches } = params;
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
        usersData.forEach((u: any) => {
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
        setExpandedBranches((prev: Record<string, boolean>) => {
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
        mappedStaff.forEach((staff: any) => {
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
            extendedHours: 0,
            nightHours: Number(nightHours.toFixed(1)),
            holidayHours: Number(holidayHours.toFixed(1))
          };
        });
        setEmployeeAttStats(statsMap);
        const allPayrolls = paySnap.docs.map(d => attachBranch({ id: d.id, ...d.data() }));
        setPayrolls(sortDesc(canViewAllPayroll ? allPayrolls : allPayrolls.filter(p => p.employee_name === (appUser as any).name || p.employee_name === appUser.user_name)));
        setLeaves(sortDesc(leaveSnap.docs.map(d => attachBranch({ id: d.id, ...d.data() }))));
        if (hrSettingsData.payday) setPayday(hrSettingsData.payday);
        void logPiiView('hr.dashboard', { ids: mappedStaff.map((s: any) => s.uid).filter(Boolean).slice(0, 50) });
      } catch (e) {
        console.error(e);
        toast.error("데이터 로드 실패");
      } finally {
        setLoading(false);
      }
    }, [appUser?.company_code, appUser?.uid, appUser?.user_name, (appUser as any)?.name, canViewAllPayroll, payrollFilterMonth]);
  return { loadAll };
}
