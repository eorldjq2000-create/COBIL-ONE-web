'use client';

import { useState, useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/apiClient';
import type { InsuranceStatus, InsuranceEvent, InsurancePremiumLedgerRow, InsuranceFilingState } from '@/lib/hr/insurance/types';
import type { HrFilingProfile } from '@/lib/hr/insurance/filingColumns';
import { exportFilingCsvHelper, exportFilingExcelHelper, printFilingHelper } from './useInsuranceFiling.parts';

export function useInsuranceFiling() {
  const [statuses, setStatuses] = useState<InsuranceStatus[]>([]);
  const [events, setEvents] = useState<InsuranceEvent[]>([]);
  const [ledger, setLedger] = useState<InsurancePremiumLedgerRow[]>([]);
  const [profile, setProfile] = useState<HrFilingProfile | null>(null);
  const [selectedMonth, setSelectedMonth] = useState('2026-03');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatuses = useCallback(async () => {
    try {
      const res = await apiFetch('/api/hr/insurance/status');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `자격 상태 조회 실패 (${res.status})`);
      }
      const data = await res.json();
      setStatuses(data.list || []);
    } catch (err: any) {
      setError(err.message || '상태 목록을 불러오지 못했습니다.');
    }
  }, []);

  const loadEvents = useCallback(async (state?: string) => {
    try {
      const url = state ? `/api/hr/insurance/events?state=${state}` : '/api/hr/insurance/events';
      const res = await apiFetch(url);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `신고 내역 조회 실패 (${res.status})`);
      }
      const data = await res.json();
      setEvents(data.list || []);
    } catch (err: any) {
      setError(err.message || '신고 내역을 불러오지 못했습니다.');
    }
  }, []);

  const loadLedger = useCallback(async (month: string) => {
    try {
      const res = await apiFetch(`/api/hr/insurance/ledger?month=${month}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `보험료 장부 조회 실패 (${res.status})`);
      }
      const data = await res.json();
      setLedger(data.list || []);
    } catch (err: any) {
      setError(err.message || '장부를 불러오지 못했습니다.');
    }
  }, []);

  const loadProfile = useCallback(async () => {
    try {
      const res = await apiFetch('/api/hr/insurance/profile');
      if (res.ok) {
        const data = await res.json();
        setProfile(data.profile || null);
      }
    } catch (err: any) {
      console.error('[LOAD_PROFILE_ERR]', err);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await Promise.all([loadStatuses(), loadEvents(), loadLedger(selectedMonth), loadProfile()]);
    } finally {
      setLoading(false);
    }
  }, [loadStatuses, loadEvents, loadLedger, loadProfile, selectedMonth]);

  useEffect(() => { refreshAll(); }, [refreshAll]);

  const updateStatus = async (payload: Partial<InsuranceStatus> & { uid: string }) => {
    try {
      const res = await apiFetch('/api/hr/insurance/status', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '상태 수정에 실패했습니다.');
      }
      toast.success('보험 상태가 업데이트되었습니다.');
      await loadStatuses();
    } catch (err: any) {
      toast.error(err.message);
      throw err;
    }
  };

  const updateEventState = async (id: string, filing_state: InsuranceFilingState) => {
    try {
      const res = await apiFetch('/api/hr/insurance/events', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, filing_state }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '신고 상태 변경 실패');
      }
      toast.success('신고 상태가 변경되었습니다.');
      await loadEvents();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const updateProfile = async (newProfile: HrFilingProfile) => {
    try {
      const res = await apiFetch('/api/hr/insurance/profile', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newProfile),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '사업장 정보 저장 실패');
      }
      const data = await res.json();
      setProfile(data.profile);
      toast.success('사업장 정보가 저장되었습니다.');
    } catch (err: any) {
      toast.error(err.message);
      throw err;
    }
  };

  const generateLedger = async (month: string) => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/hr/insurance/ledger', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ month }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '장부 생성 실패');
      }
      toast.success(`${month} 보험료 장부가 생성되었습니다.`);
      await loadLedger(month);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const reconcile = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/hr/insurance/reconcile', { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '동기화 실패');
      }
      toast.success('직원 목록 기반으로 동기화되었습니다.');
      await Promise.all([loadStatuses(), loadEvents()]);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const exportCsv = async () => {
    const ok = await exportFilingCsvHelper(events, statuses, profile, selectedMonth);
    if (ok) await loadEvents();
  };

  const exportExcel = async () => {
    const ok = await exportFilingExcelHelper(events, statuses, profile, selectedMonth);
    if (ok) await loadEvents();
  };

  const printFiling = () => {
    printFilingHelper(events, statuses, profile);
  };

  return {
    statuses, events, ledger, profile, selectedMonth, setSelectedMonth,
    loading, error, refreshAll, loadStatuses, loadEvents, loadLedger,
    updateStatus, updateEventState, updateProfile, generateLedger, reconcile,
    exportCsv, exportExcel, printFiling,
  };
}
