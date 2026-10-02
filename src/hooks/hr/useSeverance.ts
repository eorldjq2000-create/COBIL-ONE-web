import { useState, useEffect, useCallback } from 'react';

export interface StaffSeveranceItem {
  staff_id: string;
  staff_name: string;
  department: string;
  join_date: string | null;
  service_days: number;
  is_eligible: boolean;
  severance_pay: number;
  salary_info?: string;
  join_date_missing?: boolean;
}

export interface MissingJoinDateStaff {
  staff_id: string;
  staff_name: string;
  department: string;
  join_date: null;
  join_date_missing: true;
  is_eligible: false;
  severance_pay: 0;
}

export interface SeveranceProvisionData {
  base_date: string;
  total_staff_count: number;
  eligible_staff_count: number;
  total_severance_estimated: number;
  staff_list: StaffSeveranceItem[];
  missing_join_date_staff: MissingJoinDateStaff[];
  join_date_missing_staff: MissingJoinDateStaff[];
  join_date_missing_count: number;
}

export interface CreateProvisionResult {
  success: boolean;
  journal_entry_id?: string;
  provision_amount?: number;
  idempotent?: boolean;
  error?: string;
}

export function useSeverance() {
  const [data, setData] = useState<SeveranceProvisionData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isForbidden, setIsForbidden] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const fetchSeverance = useCallback(async () => {
    setLoading(true);
    setError(null);
    setIsForbidden(false);
    try {
      const res = await fetch('/api/hr/severance/provision');
      if (res.status === 403) {
        setIsForbidden(true);
        const errJson = await res.json().catch(() => ({}));
        setError(errJson.error || '접근 권한이 없습니다.');
        setLoading(false);
        return;
      }
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }
      const json = await res.json();
      setData(json);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '퇴직금 데이터 조회 실패';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSeverance();
  }, [fetchSeverance]);

  const createProvisionEntry = useCallback(
    async (amount: number, description?: string): Promise<CreateProvisionResult> => {
      setSubmitting(true);
      try {
        const idempotencyKey = crypto.randomUUID();
        const res = await fetch('/api/hr/severance/provision', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({
            provision_amount: Math.round(amount),
            description: description || '기말 퇴직급여충당부채 설정',
          }),
        });
        const resJson = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { success: false, error: resJson.error || `HTTP ${res.status}` };
        }
        await fetchSeverance();
        return {
          success: true,
          journal_entry_id: resJson.journal_entry_id,
          provision_amount: resJson.provision_amount,
          idempotent: resJson.idempotent,
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '전표 생성 실패';
        return { success: false, error: msg };
      } finally {
        setSubmitting(false);
      }
    },
    [fetchSeverance]
  );

  return {
    data,
    loading,
    error,
    isForbidden,
    submitting,
    refetch: fetchSeverance,
    createProvisionEntry,
  };
}
