import { useState, useEffect, useRef, useCallback } from 'react';
import { useApiClient } from '@/lib/apiClient';
import { useLanguage } from '@/contexts/LanguageContext';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { toast } from 'sonner';
import {
  type Contract,
  type ContractForm,
  type AllowedCarrierCode,
  validateCreate,
  buildPatchBody,
  contractErrorText,
  parseContractError,
} from './carrierContract.logic';

export function useCarrierContracts() {
  const apiFetch = useApiClient();
  const { t } = useLanguage();
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const aliveRef = useRef(true);
  const busyRef = useRef(false);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    if (isLocalInstallMode()) {
      setContracts([]);
      setStatus('ready');
      return;
    }
    try {
      const res = await apiFetch('/api/logistics/parcel/contracts', { method: 'GET' });
      const json = await res.json().catch(() => null);
      if (!aliveRef.current) return;
      if (res.ok && json && Array.isArray(json.contracts)) {
        setContracts(json.contracts);
        setStatus('ready');
      } else {
        setStatus('error');
      }
    } catch {
      if (aliveRef.current) setStatus('error');
    }
  }, [apiFetch]);

  useEffect(() => {
    reload();
  }, [reload]);

  const runAction = useCallback(
    async (
      action: () => Promise<Response>
    ): Promise<{ ok: boolean; code?: string; data?: any }> => {
      if (busyRef.current) return { ok: false };
      busyRef.current = true;
      setBusy(true);
      try {
        const res = await action();
        const json = await res.json().catch(() => null);
        if (res.ok) {
          return { ok: true, data: json };
        }
        const errCode = parseContractError(json);
        if (errCode === 'CONTRACT_CHANGED') await reload();
        toast.error(contractErrorText(errCode, t));
        return { ok: false, code: errCode };
      } catch {
        toast.error(contractErrorText(undefined, t));
        return { ok: false };
      } finally {
        if (aliveRef.current) {
          busyRef.current = false;
          setBusy(false);
        }
      }
    },
    [reload, t]
  );

  const save = useCallback(
    async (form: ContractForm): Promise<{ ok: boolean; code?: string }> => {
      const validated = validateCreate(form);
      if (!validated.ok) {
        return { ok: false, code: validated.code };
      }
      const res = await runAction(() =>
        apiFetch('/api/logistics/parcel/contracts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify(validated.body),
        })
      );
      if (res.ok) {
        toast.success(t('저장되었습니다'));
        await reload();
      }
      return { ok: res.ok, code: res.code };
    },
    [apiFetch, reload, runAction, t]
  );

  const update = useCallback(
    async (form: ContractForm, contract: Contract): Promise<{ ok: boolean; code?: string }> => {
      const patched = buildPatchBody(form, contract);
      if (!patched.ok) {
        if (patched.code === 'NO_CHANGE') {
          toast.info(contractErrorText('NO_CHANGE', t));
        }
        return { ok: false, code: patched.code };
      }
      const res = await runAction(() =>
        apiFetch(`/api/logistics/parcel/contracts/${contract.carrier_code}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patched.body),
        })
      );
      if (res.ok) {
        toast.success(t('저장되었습니다'));
        await reload();
      }
      return { ok: res.ok, code: res.code };
    },
    [apiFetch, reload, runAction, t]
  );

  const deactivate = useCallback(
    async (code: AllowedCarrierCode): Promise<{ ok: boolean; code?: string }> => {
      const res = await runAction(() =>
        apiFetch(`/api/logistics/parcel/contracts/${code}/deactivate`, {
          method: 'POST',
        })
      );
      if (res.ok) {
        toast.success(t('해지되었습니다'));
        await reload();
      }
      return { ok: res.ok, code: res.code };
    },
    [apiFetch, reload, runAction, t]
  );

  const reactivate = useCallback(
    async (contract: Contract): Promise<{ ok: boolean; code?: string }> => {
      const res = await runAction(() =>
        apiFetch(`/api/logistics/parcel/contracts/${contract.carrier_code}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ updated_at: contract.updated_at, active: true }),
        })
      );
      if (res.ok) {
        toast.success(t('다시 켜졌습니다'));
        await reload();
      }
      return { ok: res.ok, code: res.code };
    },
    [apiFetch, reload, runAction, t]
  );

  const check = useCallback(
    async (code: AllowedCarrierCode): Promise<{ ok: boolean; code?: string }> => {
      const res = await runAction(() =>
        apiFetch(`/api/logistics/parcel/contracts/${code}/check`, {
          method: 'POST',
        })
      );
      if (res.ok && res.data) {
        if (res.data.mode === 'off') {
          toast.info(t('업체 연결이 꺼져 있어 승인 확인을 할 수 없습니다'));
        } else if (res.data.approval === 'APPROVED') {
          toast.success(t('승인되었습니다'));
        } else if (res.data.approval === 'PENDING') {
          toast.info(t('아직 승인 대기 중입니다'));
        } else if (res.data.approval === 'REJECTED') {
          toast.error(t('반려되었습니다'));
        }
        await reload();
      }
      return { ok: res.ok, code: res.code };
    },
    [apiFetch, reload, runAction, t]
  );

  return { contracts, status, busy, reload, save, update, deactivate, reactivate, check };
}
