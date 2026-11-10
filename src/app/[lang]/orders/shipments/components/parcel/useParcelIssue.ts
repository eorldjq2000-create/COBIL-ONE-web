import { useState, useEffect, useRef, useCallback } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiFetch } from '@/lib/apiClient';
import type { WaybillRecord } from '@/lib/logistics/waybill/waybill';
import type { Contract } from '@/components/settings/parcel/carrierContract.logic';
import { type IssueItem, unresolvedKinds, summarizeIssueResponse, keyAfterResponse } from './issueState.logic';
import { type RecipientForm, type IssueFormState, validateIssueForm, newIdempotencyKey, issueErrorText } from './issueForm.logic';
import { runTrackingRefresh } from './runTrackingRefresh';

export function useParcelIssue(shipment: any, appUser: unknown) {
  const { t } = useLanguage();
  const tRef = useRef(t); tRef.current = t; const refreshIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [contracts, setContracts] = useState<Contract[]>([]); const [contractDenied, setContractDenied] = useState(false);
  const [recipientDefault, setRecipientDefault] = useState<(RecipientForm & { source?: string }) | null>(null); const [issues, setIssues] = useState<IssueItem[]>([]); const [waybills, setWaybills] = useState<WaybillRecord[]>([]);
  const [busy, setBusy] = useState(false); const [lockReason, setLockReason] = useState<'CHECKING' | 'NETWORK' | null>(null);
  const [lastResults, setLastResults] = useState<any[] | null>(null); const [lastErrorCode, setLastErrorCode] = useState<string | null>(null);
  const aliveRef = useRef(true); const busyActionRef = useRef<Record<string, boolean>>({}); const fallbackKeyRef = useRef('');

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
      const res = await apiFetch(`/api/v2/r/parcel-issues?shipment_id=${shipment.id}`);
      if (res.ok && aliveRef.current) {
        const body = await res.json().catch(() => null);
        const list = body?.rows || body?.issues || [];
        if (aliveRef.current) setIssues(list);
      }
    } catch {}
  }, [shipment.id]);

  useEffect(() => {
    aliveRef.current = true;
    (async () => {
      try {
        const [cRes, iRes] = await Promise.all([
          apiFetch('/api/v2/r/parcel-contracts'),
          apiFetch(`/api/v2/r/parcel-issues?shipment_id=${shipment.id}`),
        ]);
        if (!aliveRef.current) return;
        if (cRes.status === 403) { setContractDenied(true); setContracts([]); }
        else if (cRes.ok) {
          const cd = await cRes.json().catch(() => null); const raw = cd?.rows || cd?.contracts || [];
          setContracts(raw.filter((c: any) => (c.status === 'ACTIVE' || c.active) && (c.approval === 'APPROVED' || !c.approval)));
        }
        if (shipment) {
          setRecipientDefault({
            name: shipment.recipient_name || shipment.client_name || '', phone: shipment.recipient_phone || shipment.phone || '',
            zip: shipment.postal_code || shipment.zip || '', address: shipment.shipping_address || shipment.address || '',
            address_detail: shipment.shipping_address_detail || shipment.address_detail || '', source: 'SHIPMENT',
          });
        }
        if (iRes.ok) {
          const id = await iRes.json().catch(() => null);
          const list = id?.rows || id?.issues || [];
          if (list) setIssues(list);
        }
        setStatus('ready');
      } catch { if (aliveRef.current) setStatus('error'); }
    })();
    return () => { aliveRef.current = false; };
  }, [shipment?.id]);

  const pollChecking = useCallback(async (key: string, attemptsLeft = 5) => {
    if (!aliveRef.current || attemptsLeft <= 0) return;
    setTimeout(async () => {
      if (!aliveRef.current) return;
      try {
        const res = await apiFetch(`/api/v2/r/parcel-issues?shipment_id=${shipment.id}&external_key=${key}`);
        if (res.ok && aliveRef.current) {
          const b = await res.json().catch(() => null);
          const list = b?.rows || b?.issues || [];
          if (list.length > 0) {
            await reloadIssues();
            if (!list.some((m: any) => m.state === 'PENDING' || m.state === 'UNKNOWN' || m.status === 'OPEN' || m.status === 'RETRYING')) {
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
      const qRes = await apiFetch(`/api/v2/r/parcel-issues?shipment_id=${shipment.id}&external_key=${key}`);
      if (qRes.ok) {
        const qb = await qRes.json().catch(() => null);
        const list = qb?.rows || qb?.issues || [];
        if (list.length > 0) { await reloadIssues(); setLockReason(null); rotateIdemKey(); return; }
      }
      const retryRes = await apiFetch('/api/v2/logistics/parcel', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(payload),
      });
      const rb = await retryRes.json().catch(() => null);
      if (retryRes.status === 202) { await reloadIssues(); setLockReason('CHECKING'); pollChecking(key); return; }
      const sm = summarizeIssueResponse(retryRes.status, rb);
      if (sm.kind === 'DONE') {
        setLastResults(sm.results);
        if (rb?.shipment?.waybills) setWaybills(rb.shipment.waybills);
        await reloadIssues(); setLockReason(null); rotateIdemKey(); return;
      }
    } catch {}
    setLockReason('NETWORK');
  }, [shipment.id, reloadIssues, rotateIdemKey, pollChecking]);

  const issue = useCallback(async (form: IssueFormState): Promise<boolean> => {
    const v = validateIssueForm(form);
    if (!v.valid || busy || busyActionRef.current.issue || unresolvedKinds(issues).length > 0 || lockReason !== null) return false;
    busyActionRef.current.issue = true; setBusy(true); setLastErrorCode(null);
    const key = getIdemKey();
    const selectedContract = contracts.find((c: any) => c.carrier_code === form.carrier_code || c.id === form.carrier_code) || contracts[0];
    const contractId = (selectedContract as any)?.id || (selectedContract as any)?.contract_id || form.carrier_code;
    const payload = { shipment_id: shipment.id, contract_id: contractId };
    try {
      const res = await apiFetch('/api/v2/logistics/parcel', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (res.status === 202) {
        setLockReason('CHECKING'); pollChecking(key);
        if (keyAfterResponse(res.status) === 'ROTATE') rotateIdemKey(); return true;
      }
      const summary = summarizeIssueResponse(res.status, body);
      if (summary.kind === 'DONE') {
        setLastResults(summary.results);
        if (body?.shipment?.waybills) setWaybills(body.shipment.waybills);
        await reloadIssues();
      } else if (summary.kind === 'IN_PROGRESS') {
        setLockReason('CHECKING'); pollChecking(key);
      } else { setLastErrorCode(summary.code); toast.error(issueErrorText(summary.code, tRef.current)); }
      if (keyAfterResponse(res.status) === 'ROTATE') rotateIdemKey();
      return summary.kind === 'DONE';
    } catch {
      await recoverNetwork(key, payload);
      return false;
    } finally {
      if (aliveRef.current) { busyActionRef.current.issue = false; setBusy(false); }
    }
  }, [busy, issues, lockReason, getIdemKey, contracts, shipment.id, reloadIssues, pollChecking, rotateIdemKey, recoverNetwork]);

  const runAction = useCallback(async (k: string, url: string, opts: RequestInit, onOk?: (b: any, s: number) => void) => {
    if (busyActionRef.current[k]) return;
    busyActionRef.current[k] = true;
    try {
      const res = await apiFetch(url, opts); const b = await res.json().catch(() => null);
      if (res.ok || res.status === 202) onOk?.(b, res.status);
      else toast.error(issueErrorText(b?.code, tRef.current));
      await reloadIssues();
    } catch { toast.error(tRef.current('처리하지 못했습니다. 잠시 후 다시 시도하세요.')); }
    finally { busyActionRef.current[k] = false; }
  }, [reloadIssues]);

  const retry = useCallback((id: string, row_version = 1) => runAction(`retry_${id}`, `/api/v2/logistics/parcel/${id}/retry`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ row_version }) }), [runAction]);
  const resolve = useCallback((id: string) => runAction(`res_${id}`, `/api/v2/logistics/parcel/${id}/retry`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ row_version: 1 }) }), [runAction]);
  const cancel = useCallback((id: string, k: string) => runAction(`can_${id}`, `/api/v2/logistics/parcel/issues/${id}/cancel`, { method: 'POST', headers: { 'Idempotency-Key': k } }, (b, s) => {
    if (s === 200 && b?.state === 'CANCELED') toast.success(tRef.current('취소됨, 코인 반환')); else if (s === 202) toast.info(tRef.current('취소 확인 중 — 잠시 후 [결과 확인]'));
  }), [runAction]);
  const markFailed = useCallback((id: string, reason: string) => runAction(`mf_${id}`, `/api/v2/logistics/parcel/issues/${id}/mark-failed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) }), [runAction]);
  const ackOrphan = useCallback((id: string, reason: string) => runAction(`ack_${id}`, `/api/v2/logistics/parcel/issues/${id}/ack-orphan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) }), [runAction]);

  const refreshTracking = useCallback(async () => {
    if (busyActionRef.current.refresh) return;
    busyActionRef.current.refresh = true;
    const sig = JSON.stringify(['POST', `/api/v2/shipments/${shipment.id}/tracking-refresh`, null]);
    if (!refreshIdemRef.current || refreshIdemRef.current.sig !== sig) refreshIdemRef.current = { sig, key: crypto.randomUUID() };
    try {
      const r = await runTrackingRefresh({ shipmentId: shipment.id, waybills, t: tRef.current, idempotencyKey: refreshIdemRef.current.key });
      if (r.status === 'DONE' || r.status === 'MANUAL') refreshIdemRef.current = null;
      if (r.waybills) setWaybills(r.waybills);
      if (r.status !== 'CANCELLED') await reloadIssues();
    } finally { busyActionRef.current.refresh = false; }
  }, [shipment.id, waybills, reloadIssues]);

  return {
    status, contracts, contractDenied, recipientDefault, issues, waybills, busy, lockReason, lastResults, lastErrorCode,
    reloadIssues, issue, resolve, retry, cancel, markFailed, ackOrphan, refreshTracking, retryNetwork: () => setLockReason(null),
  };
}
