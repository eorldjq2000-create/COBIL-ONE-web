import { toast } from 'sonner';

export const DEFAULT_BRANCH = '본사';
interface UsePayrollLedgerDownloadParams {
  allStaff: Record<string, any>[]; checkedBranches: string[]; employeeAttStats: Record<string, any>;
  payrollFilterMonth: string; payrollSettings: Record<string, any> | null; payrolls: Record<string, any>[];
}
export function usePayrollLedgerDownload(_params: UsePayrollLedgerDownloadParams) {
  return { handleDownloadPayrollLedger: async () => {
    toast.error('급여대장 내보내기 준비 중 · 정책 확정이 필요합니다.');
  } };
}
