import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { toast } from 'sonner';
import {
  CreateContractInput,
  UpdateContractInput,
} from '@/validators/hrContract.schema';

export interface EmploymentContract {
  id: string;
  employee_uid: string;
  employee_name: string;
  contract_type: '정규직' | '계약직' | '단시간' | '일용';
  start_date: string;
  end_date?: string | null;
  wage_type: '월급' | '시급' | '연봉';
  wage_amount: number;
  work_hours_per_week: number;
  duties: string;
  status: 'DRAFT' | 'SENT' | 'SIGNED';
  created_by: string;
  created_at: string;
  sent_at?: string | null;
  signed_at?: string | null;
  signer_uid?: string | null;
  sign_ip?: string | null;
  sign_user_agent?: string | null;
}

export function useEmploymentContracts() {
  const [contracts, setContracts] = useState<EmploymentContract[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchContracts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/hr/contracts');
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '근로계약서 목록 조회에 실패했습니다');
      }
      const data = await res.json();
      setContracts(data.contracts || []);
    } catch (err: any) {
      console.error('[USE_EMPLOYMENT_CONTRACTS_FETCH_ERROR]', err);
      setError(err.message || '근로계약서 목록을 불러오는 중 오류가 발생했습니다');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchContracts();
  }, [fetchContracts]);

  const createContract = async (payload: Omit<CreateContractInput, 'action'>) => {
    try {
      const res = await apiFetch('/api/hr/contracts', {
        method: 'POST',
        body: JSON.stringify({
          action: 'CREATE',
          ...payload,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '계약서 생성에 실패했습니다');
      }
      toast.success('표준 근로계약서 초안(DRAFT)이 생성되었습니다');
      await fetchContracts();
      return true;
    } catch (err: any) {
      toast.error(err.message || '계약서 생성 중 오류가 발생했습니다');
      return false;
    }
  };

  const sendContract = async (contractId: string) => {
    try {
      const res = await apiFetch('/api/hr/contracts', {
        method: 'POST',
        body: JSON.stringify({
          action: 'SEND',
          contract_id: contractId,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '계약서 발송에 실패했습니다');
      }
      toast.success('근로계약서가 서명 요청(SENT) 상태로 발송되었습니다');
      await fetchContracts();
      return true;
    } catch (err: any) {
      toast.error(err.message || '계약서 발송 중 오류가 발생했습니다');
      return false;
    }
  };

  const signContract = async (contractId: string) => {
    try {
      const res = await apiFetch('/api/hr/contracts', {
        method: 'POST',
        body: JSON.stringify({
          action: 'SIGN',
          contract_id: contractId,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '전자서명 처리에 실패했습니다');
      }
      toast.success('전자서명 및 감사 이력(IP/시각) 기록이 완료되었습니다');
      await fetchContracts();
      return true;
    } catch (err: any) {
      toast.error(err.message || '전자서명 중 오류가 발생했습니다');
      return false;
    }
  };

  const updateContract = async (payload: Omit<UpdateContractInput, 'action'>) => {
    try {
      const res = await apiFetch('/api/hr/contracts', {
        method: 'POST',
        body: JSON.stringify({
          action: 'UPDATE',
          ...payload,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '계약서 수정에 실패했습니다');
      }
      toast.success('계약서가 수정되었습니다');
      await fetchContracts();
      return true;
    } catch (err: any) {
      toast.error(err.message || '계약서 수정 중 오류가 발생했습니다');
      return false;
    }
  };

  return {
    contracts,
    loading,
    error,
    refresh: fetchContracts,
    createContract,
    sendContract,
    signContract,
    updateContract,
  };
}
