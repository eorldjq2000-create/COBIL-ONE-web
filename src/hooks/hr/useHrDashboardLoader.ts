import { useEffect, useCallback } from 'react';
import { employeeSchema, useHrRows } from './useHrRows';
import { attendanceEventSchema, leaveSchema } from './hrSchemas';

export const DEFAULT_BRANCH = '본사';
interface UseHrDashboardLoaderParams { [key: string]: any }

export function useHrDashboardLoader(params: UseHrDashboardLoaderParams) {
  const employees = useHrRows('employees', employeeSchema);
  const events = useHrRows('attendance-events', attendanceEventSchema);
  const leaves = useHrRows('leave-requests', leaveSchema);
  const { setAllStaff, setAttendances, setLeaves, setLoading, setPayrolls, setUniqueBranches, setCheckedBranches } = params;
  useEffect(() => {
    setAllStaff((employees.data ?? []).map(employee => ({ ...employee, uid: employee.member_id, user_name: employee.name })));
    setAttendances(events.data ?? []);
    setLeaves(leaves.data ?? []);
    setPayrolls([]);
    setUniqueBranches([]);
    setCheckedBranches([]);
    setLoading(employees.loading || events.loading || leaves.loading);
  }, [employees.data, events.data, leaves.data, employees.loading, events.loading, leaves.loading,
    setAllStaff, setAttendances, setLeaves, setPayrolls, setUniqueBranches, setCheckedBranches, setLoading]);
  const { refetch: reloadEmployees } = employees;
  const { refetch: reloadEvents } = events;
  const { refetch: reloadLeaves } = leaves;
  const loadAll = useCallback(async () => {
    await Promise.all([reloadEmployees(), reloadEvents(), reloadLeaves()]);
  }, [reloadEmployees, reloadEvents, reloadLeaves]);
  return { loadAll };
}
