import { useRef } from 'react';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { employeeSchema, useHrRows } from './useHrRows';
import { attendanceEventSchema } from './hrSchemas';
import { toKstDateString } from '@/lib/kst';
import { toast } from 'sonner';

interface UseHrCheckInActionParams {
  apiFetch?: (input: string, init?: RequestInit) => Promise<Response>;
  appUser: any; attendances: any[]; loadAll: () => Promise<unknown> | unknown; setLoading: (value: boolean) => void;
}

export function useHrCheckInAction({ loadAll }: UseHrCheckInActionParams) {
  const employees = useHrRows('employees', employeeSchema);
  const events = useHrRows('attendance-events', attendanceEventSchema);
  const mutation = useV2Mutation('attendance-events', events.context);
  const busy = useRef(false);
  const handleCheckIn = async () => {
    if (busy.current) return;
    const employee = employees.data?.find(item => item.member_id === events.memberId);
    if (!employee || !events.context.enabled || events.loading || events.error || employees.error) {
      toast.error('직원 연결 정보를 확인하세요.');
      return;
    }
    busy.current = true;
    try {
      const today = toKstDateString();
      const latest = events.data?.filter(event => event.employee_id === employee.id &&
        toKstDateString(new Date(event.occurred_at)) === today &&
        ['CLOCK_IN', 'CLOCK_OUT'].includes(event.event_type))
        .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0];
      await mutation.mutate({ employee_id: employee.id,
        event_type: latest?.event_type === 'CLOCK_IN' ? 'CLOCK_OUT' : 'CLOCK_IN',
        occurred_at: new Date().toISOString(), source: 'HR_WEB', idempotency_key: crypto.randomUUID() });
      await events.refetch();
      await loadAll();
    } catch { toast.error('출퇴근 처리에 실패했습니다.'); } finally { busy.current = false; }
  };
  return { handleCheckIn };
}
