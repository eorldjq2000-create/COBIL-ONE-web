import { useState } from "react";

export const DEFAULT_BRANCH = "본사";

export function useHrDashboardUiState() {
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

  return {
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
  };
}
