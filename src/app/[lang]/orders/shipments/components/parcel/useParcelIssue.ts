import { useState, useEffect, useRef, useCallback } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiFetch } from '@/lib/apiClient';
import type { WaybillRecord } from '@/lib/logistics/waybill/waybill';
import type { Contract } from '@/components/settings/parcel/carrierContract.logic';
import { type IssueItem, unresolvedKinds, summarizeIssueResponse, keyAfterResponse } from './issueState.logic';
import { type RecipientForm, type IssueFormState, validateIssueForm, buildIssuePayload, newIdempotencyKey, issueErrorText } from './issueForm.logic';

export function useParcelIssue(shipment: any, appUser: unknown) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [contracts, setContracts] = useState<Contract[]>([]); const [contractDenied, setContractDenied] = useState(false);
  const [recipientDefault, setRecipientDefault] = useState<(RecipientForm & { source?: string }) | null>(null);
  const [issues, setIssues] = useState<IssueItem[]>([]);
  const [waybills, setWaybills] = useState<WaybillRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [lockReason, setLockReason] = useState<'CHECKING' | 'NETWORK' | null>(null);
  const [lastResults, setLastResults] = useState<any[] | null>(null);
  const [lastErrorCode, setLastErrorCode] = useState<string | null>(null);

  const aliveRef = useRef(true);
  const busyActionRef = useRef<Record<string, boolean>>({});
  const fallbackKeyRef = useRef('');

  const getIdemKey = useCallback(() => {
    try {
      const k = sessionStorage.getItem(`parcel-issue-key:${shipment.id}`);
      if (k) return k;
      const nk = newIdempotencyKey();
      sessionStorage.setItem(`parcel-issue-key:${shipment.id}`, nk);
      return nk;
    } catch {
      if (!fallbackKeyRef.current) fallbackKeyRef.current = newIdempotencyKey();
      return fallbackKeyRef.current;
    }
  }, [shipment.id]);

  const rotateIdemKey = useCallback(() => {
    const nk = newIdempotencyKey();
    try { sessionStorage.setItem(`parcel-issue-key:${shipment.id}`, nk); } catch { fallbackKeyRef.current = nk; }
    return nk;
  }, [shipment.id]);

  const reloadIssues = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/logistics/parcel/issues?shipment_id=${shipment.id}`);
      if (res.ok && aliveRef.current) {
        const body = await res.json().catch(() => null);
        if (body?.issues && aliveRef.current) setIssues(body.issues);
      }
    } catch {}
  }, [shipment.id]);

  useEffect(() => {
    aliveRef.current = true;
    (async () => {
      try {
        const [cRes, rRes, iRes] = await Promise.all([
          apiFetch('/api/logistics/parcel/contracts'),
          apiFetch(`/api/logistics/parcel/recipient-default?shipment_id=${shipment.id}`),
          apiFetch(`/api/logistics/parcel/issues?shipment_id=${shipment.id}`),
        ]);
        if (!aliveRef.current) return;
        if (cRes.status === 403) { setContractDenied(true); setContracts([]); }
        else if (cRes.ok) {
          const cd = await cRes.json().catch(() => null);
          setContracts((cd?.contracts || []).filter((c: any) => c.active && c.approval === 'APPROVED'));
        }
        if (rRes.ok) {
          const rd = await rRes.json().catch(() => null);
          if (rd) setRecipientDefault({ name: rd.name || '', phone: rd.phone || '', zip: rd.zip || '', address: rd.address || '', address_detail: rd.address_detail || '', source: rd.source });
        }
        if (iRes.ok) {
          const id = await iRes.json().catch(() => null);
          if (id?.issues) setIssues(id.issues);
        }
        setStatus('ready');
      } catch { if (aliveRef.current) setStatus('error'); }
    })();
    return () => { aliveRef.current = false; };
  }, [shipment.id]);

  const pollChecking = useCallback(async (key: string, attemptsLeft = 5) => {
    if (!aliveRef.current || attemptsLeft <= 0) return;
    setTimeout(async () => {
      if (!aliveRef.current) return;
      try {
        const res = await apiFetch(`/api/logistics/parcel/issues?shipment_id=${shipment.id}&key=${key}`);
        if (res.ok && aliveRef.current) {
          const b = await res.json().catch(() => null);
          const list = b?.issues || [];
          if (list.length > 0) {
            await reloadIssues();
            if (!list.some((m: any) => m.state === 'PENDING' || m.state === 'UNKNOWN')) {
              setLockReason(null); rotateIdemKey(); return;
            }
          }
        }
      } catch {}
      pollChecking(key, attemptsLeft - 1);
    }, 3000);
  }, [shipment.id, reloadIssues, rotateIdemKey]);

  const recoverNetwork = useCallback(async (key: string, payload: any) => {
    try {
      const qRes = await apiFetch(`/api/logistics/parcel/issues?shipment_id=${shipment.id}&key=${key}`);
      if (qRes.ok) {
        const qb = await qRes.json().catch(() => null);
        if (qb?.issues?.length > 0) {
          await reloadIssues(); setLockReason(null); rotateIdemKey(); return;
        }
      }
      const retryRes = await apiFetch('/api/logistics/parcel/issue', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(payload),
      });
      const rb = await retryRes.json().catch(() => null);
      const sm = summarizeIssueResponse(retryRes.status, rb);
      if (sm.kind === 'DONE') {
        setLastResults(sm.results);
        if (rb?.shipment?.waybills) setWaybills(rb.shipment.waybills);
        await reloadIssues(); setLockReason(null); rotateIdemKey(); return;
      }
    } catch {}
    setLockReason('NETWORK');
  }, [shipment.id, reloadIssues, rotateIdemKey]);

  const issue = useCallback(async (form: IssueFormState): Promise<boolean> => {
    const v = validateIssueForm(form);
    if (!v.valid || busy || busyActionRef.current.issue || unresolvedKinds(issues).length > 0 || lockReason !== null) return false;
    busyActionRef.current.issue = true; setBusy(true); setLastErrorCode(null);
    const key = getIdemKey();
    const payload = buildIssuePayload(shipment.id, form);
    try {
      const res = await apiFetch('/api/logistics/parcel/issue', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      const summary = summarizeIssueResponse(res.status, body);
      if (summary.kind === 'DONE') {
        setLastResults(summary.results);
        if (body?.shipment?.waybills) setWaybills(body.shipment.waybills);
        await reloadIssues();
      } else if (summary.kind === 'IN_PROGRESS') {
        setLockReason('CHECKING'); pollChecking(key);
      } else {
        setLastErrorCode(summary.code); toast.error(issueErrorText(summary.code, t));
      }
      if (keyAfterResponse(res.status) === 'ROTATE') rotateIdemKey();
      return summary.kind === 'DONE';
    } catch {
      await recoverNetwork(key, payload);
      return false;
    } finally {
      if (aliveRef.current) { busyActionRef.current.issue = false; setBusy(false); }
    }
  }, [busy, issues, lockReason, getIdemKey, shipment.id, reloadIssues, pollChecking, t, rotateIdemKey, recoverNetwork]);

  const runAction = useCallback(async (k: string, url: string, opts: RequestInit, onOk?: (b: any, s: number) => void) => {
    if (busyActionRef.current[k]) return;
    busyActionRef.current[k] = true;
    try {
      const res = await apiFetch(url, opts);
      const b = await res.json().catch(() => null);
      if (res.ok || res.status === 202) onOk?.(b, res.status);
      else toast.error(issueErrorText(b?.code, t));
      await reloadIssues();
    } catch { toast.error(t('처리하지 못했습니다. 잠시 후 다시 시도하세요.')); }
    finally { busyActionRef.current[k] = false; }
  }, [reloadIssues, t]);

  const resolve = useCallback((id: string) => runAction(`res_${id}`, `/api/logistics/parcel/issues/${id}/resolve`, { method: 'POST' }), [runAction]);
  const cancel = useCallback((id: string, k: string) => runAction(`can_${id}`, `/api/logistics/parcel/issues/${id}/cancel`, { method: 'POST', headers: { 'Idempotency-Key': k } }, (b, s) => {
    if (s === 200 && b?.state === 'CANCELED') toast.success(t('취소됨, 코인 반환'));
    else if (s === 202) toast.info(t('취소 확인 중 — 잠시 후 [결과 확인]'));
  }), [runAction, t]);
  const markFailed = useCallback((id: string, reason: string) => runAction(`mf_${id}`, `/api/logistics/parcel/issues/${id}/mark-failed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) }), [runAction]);
  const ackOrphan = useCallback((id: string, reason: string) => runAction(`ack_${id}`, `/api/logistics/parcel/issues/${id}/ack-orphan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) }), [runAction]);

  const refreshTracking = useCallback(async () => {
    if (busyActionRef.current.refresh) return;
    busyActionRef.current.refresh = true;
    try {
      const res = await apiFetch(`/api/logistics/shipments/${shipment.id}/tracking-refresh`, { method: 'POST' });
      const b = await res.json().catch(() => null);
      if (res.ok) {
        if (b?.mode === 'manual') toast.info(t('택배사 연동이 꺼져 있습니다. 번호만 관리됩니다.'));
        else { toast.success(t('추적 상태가 갱신되었습니다.')); if (b?.waybills) setWaybills(b.waybills); }
      } else toast.error(issueErrorText(b?.code, t));
      await reloadIssues();
    } catch { toast.error(t('추적 갱신에 실패했습니다.')); }
    finally { busyActionRef.current.refresh = false; }
  }, [shipment.id, reloadIssues, t]);

  return {
    status, contracts, contractDenied, recipientDefault, issues, waybills, busy, lockReason, lastResults, lastErrorCode,
    reloadIssues, issue, resolve, cancel, markFailed, ackOrphan, refreshTracking, retryNetwork: () => setLockReason(null),
  };
}
