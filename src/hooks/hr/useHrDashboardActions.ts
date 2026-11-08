import { toast } from 'sonner';

interface UseHrDashboardActionsParams {
  apiFetch?: (input: string, init?: RequestInit) => Promise<Response>;
  appUser: any; loadAll: () => Promise<unknown> | unknown; setPayday: (value: string) => void;
}
export function useHrDashboardActions(_params: UseHrDashboardActionsParams) {
  const unavailable = async (..._args: unknown[]) => {
    toast.error('준비 중 · 자원 보강 및 정책 확정이 필요합니다.');
    throw new Error('HR_NOT_AVAILABLE');
  };
  return { handlePayroll: unavailable, handleLeave: unavailable, handleTogglePaid: unavailable, handleSavePayday: unavailable };
}
