import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { toast } from 'sonner';
import { CreateTaskInput } from '@/validators/wbsTimesheet.schema';

export interface WbsProject {
  id: string;
  project_name: string;
  budget: number | null;
}

export interface WbsTaskItem {
  id: string;
  project_id: string;
  project_name: string;
  task_name: string;
  assignee_uid: string;
  assignee_name: string;
  planned_hours: number;
  actual_hours: number;
  status: 'OPEN' | 'SUBMITTED' | 'APPROVED';
  created_at: string;
  approved_by?: string | null;
  approved_at?: string | null;
}

export function useWbsTimesheet() {
  const [projects, setProjects] = useState<WbsProject[]>([]);
  const [tasks, setTasks] = useState<WbsTaskItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTimesheetData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/hr/wbs-timesheet');
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'WBS 타임시트 데이터 조회에 실패했습니다');
      }
      const data = await res.json();
      setProjects(data.projects || []);
      setTasks(data.tasks || []);
    } catch (err: any) {
      console.error('[USE_WBS_TIMESHEET_FETCH_ERROR]', err);
      setError(err.message || 'WBS 타임시트 데이터를 불러오는 중 오류가 발생했습니다');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTimesheetData();
  }, [fetchTimesheetData]);

  const createTask = async (payload: Omit<CreateTaskInput, 'action'>) => {
    try {
      const res = await apiFetch('/api/hr/wbs-timesheet', {
        method: 'POST',
        body: JSON.stringify({
          action: 'CREATE_TASK',
          ...payload,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '과제 생성에 실패했습니다');
      }
      toast.success('신규 WBS 과제가 등록되었습니다');
      await fetchTimesheetData();
      return true;
    } catch (err: any) {
      toast.error(err.message || '과제 생성 중 오류가 발생했습니다');
      return false;
    }
  };

  const logHours = async (taskId: string, hours: number) => {
    try {
      const res = await apiFetch('/api/hr/wbs-timesheet', {
        method: 'POST',
        body: JSON.stringify({
          action: 'LOG_HOURS',
          task_id: taskId,
          hours,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '공수 기록에 실패했습니다');
      }
      toast.success(`공수 ${hours}시간이 기록되었습니다`);
      await fetchTimesheetData();
      return true;
    } catch (err: any) {
      toast.error(err.message || '공수 기록 중 오류가 발생했습니다');
      return false;
    }
  };

  const submitTask = async (taskId: string) => {
    try {
      const res = await apiFetch('/api/hr/wbs-timesheet', {
        method: 'POST',
        body: JSON.stringify({
          action: 'SUBMIT',
          task_id: taskId,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '공수 제출에 실패했습니다');
      }
      toast.success('공수가 승인 요청(SUBMITTED)되었습니다');
      await fetchTimesheetData();
      return true;
    } catch (err: any) {
      toast.error(err.message || '공수 제출 중 오류가 발생했습니다');
      return false;
    }
  };

  const approveTask = async (taskId: string) => {
    try {
      const res = await apiFetch('/api/hr/wbs-timesheet', {
        method: 'POST',
        body: JSON.stringify({
          action: 'APPROVE',
          task_id: taskId,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '공수 승인에 실패했습니다');
      }
      toast.success('공수가 승인(APPROVED)되었습니다');
      await fetchTimesheetData();
      return true;
    } catch (err: any) {
      toast.error(err.message || '공수 승인 중 오류가 발생했습니다');
      return false;
    }
  };

  return {
    projects,
    tasks,
    loading,
    error,
    refresh: fetchTimesheetData,
    createTask,
    logHours,
    submitTask,
    approveTask,
  };
}
