'use client';

import { useState, useEffect, useCallback } from 'react';
import { getAuth } from 'firebase/auth';
import { toast } from 'sonner';
import { KillSwitchKey, defaultSwitches } from '@/lib/killSwitches';

interface KillSwitchesData {
  exists: boolean;
  kill_switches: Record<KillSwitchKey, boolean>;
}

export function useKillSwitches() {
  const [loading, setLoading] = useState(true);
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [exists, setExists] = useState<boolean>(true);
  const [switches, setSwitches] = useState<Record<KillSwitchKey, boolean>>(defaultSwitches());

  const fetchSwitches = useCallback(async () => {
    try {
      setLoading(true);
      const auth = getAuth();
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;

      const res = await fetch('/api/admin/kill-switches', {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        throw new Error('긴급차단 스위치 조회 실패');
      }

      const data: KillSwitchesData = await res.json();
      setExists(data.exists);
      if (data.kill_switches) {
        setSwitches(data.kill_switches);
      }
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || '스위치 상태 조회 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSwitches();
  }, [fetchSwitches]);

  const updateSwitch = async (key: KillSwitchKey, nextState: boolean) => {
    try {
      setUpdatingKey(key);
      const auth = getAuth();
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        toast.error('인증 토큰이 없습니다. 다시 로그인해 주세요.');
        return;
      }

      const res = await fetch('/api/admin/kill-switches', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ key, enabled: nextState }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '스위치 상태 변경 실패');
      }

      setSwitches((prev) => ({ ...prev, [key]: nextState }));
      setExists(true);
      toast.success(`${key} 스위치가 ${nextState ? '운영' : '차단'} 상태로 변경되었습니다.`);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || '스위치 상태 변경 중 오류가 발생했습니다.');
    } finally {
      setUpdatingKey(null);
    }
  };

  return {
    loading,
    updatingKey,
    exists,
    switches,
    fetchSwitches,
    updateSwitch,
  };
}
