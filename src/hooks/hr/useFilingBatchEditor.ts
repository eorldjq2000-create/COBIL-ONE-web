'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { KST_OFFSET_MS } from '@/lib/kst';
import { type FilingForm, type LineEditItem, buildPatch } from '@/app/[lang]/hr/insurances/filing/filingEditor.logic';
import type { FilingAgency, FilingBatchKind } from '@/app/[lang]/hr/insurances/filing/filingBatch.logic';

export interface BatchLineItem {
  uid: string; employee_name?: string; event_id?: string;
  supplement?: Record<string, unknown>; excluded?: boolean;
}
export interface FilingBatchDetail {
  id: string; kind: FilingBatchKind; agency: FilingAgency; period?: string | null;
  version: number; status: string; lines: BatchLineItem[];
  form_id?: string; form_verified_at_create?: boolean; created_at: string;
}
export interface ValidationErrorItem { row: number; uid: string; field: string; code: string; }
export interface ValidationResult {
  rows?: number; errors: ValidationErrorItem[]; warnings: ValidationErrorItem[];
  form?: { id: string; verified: boolean };
}

function formatKstTime(d: Date): string {
  const s = new Date(d.getTime() + KST_OFFSET_MS);
  return `${String(s.getUTCHours()).padStart(2, '0')}:${String(s.getUTCMinutes()).padStart(2, '0')}`;
}

export function useFilingBatchEditor(batchId: string | null) {
  const [batch, setBatch] = useState<FilingBatchDetail | null>(null);
  const [form, setForm] = useState<FilingForm | null>(null);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pendingEditsRef = useRef<Map<string, LineEditItem>>(new Map());
  const batchRef = useRef<FilingBatchDetail | null>(null);
  batchRef.current = batch;

  const runValidate = useCallback(async (id: string) => {
    try {
      const res = await apiFetch(`/api/hr/filing/batches/${id}/validate`);
      if (res.ok && mountedRef.current) {
        const d = await res.json();
        setValidation({
          rows: d.rows,
          errors: Array.isArray(d.errors) ? d.errors : [],
          warnings: Array.isArray(d.warnings) ? d.warnings : [],
          form: d.form,
        });
      }
    } catch { /* silent */ }
  }, []);

  const loadData = useCallback(async (id: string) => {
    setError(null);
    setConflict(false);
    try {
      const res = await apiFetch(`/api/hr/filing/batches/${id}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        if (mountedRef.current) setError(errJson.code || 'LOAD_FAILED');
        return;
      }
      const data: FilingBatchDetail = await res.json();
      if (!mountedRef.current) return;
      setBatch(data);

      const yr = data.period ? parseInt(data.period.slice(0, 4), 10)
        : new Date(new Date(data.created_at).getTime() + KST_OFFSET_MS).getUTCFullYear();
      const fRes = await apiFetch(`/api/hr/filing/forms?kind=${data.kind}&agency=${data.agency}&year=${yr}`);
      if (fRes.ok && mountedRef.current) setForm(await fRes.json());
      await runValidate(id);
    } catch {
      if (mountedRef.current) setError('NETWORK_ERROR');
    }
  }, [runValidate]);

  useEffect(() => {
    mountedRef.current = true;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    pendingEditsRef.current.clear();
    if (batchId) loadData(batchId);
    else { setBatch(null); setForm(null); setValidation(null); }
    return () => {
      mountedRef.current = false;
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [batchId, loadData]);

  const flushEdits = useCallback(async () => {
    const cur = batchRef.current;
    if (!cur || !batchId || pendingEditsRef.current.size === 0) return;
    const edits = Array.from(pendingEditsRef.current.values());
    pendingEditsRef.current.clear();
    setSaving(true);
    try {
      const res = await apiFetch(`/api/hr/filing/batches/${batchId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPatch(cur.version, edits)),
      });
      if (!mountedRef.current) return;
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        if (errJson.code === 'VERSION_CONFLICT') setConflict(true);
        else setError(errJson.code || 'SAVE_FAILED');
        return;
      }
      setBatch(await res.json());
      setSavedAt(formatKstTime(new Date()));
      await runValidate(batchId);
    } catch {
      if (mountedRef.current) setError('SAVE_FAILED');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }, [batchId, runValidate]);

  const scheduleFlush = useCallback(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(flushEdits, 600);
  }, [flushEdits]);

  const edit = useCallback((uid: string, field: string, value: unknown) => {
    setBatch((prev) => {
      if (!prev) return prev;
      const lines = prev.lines.map((l) => {
        if (l.uid !== uid) return l;
        const supplement = { ...(l.supplement || {}), [field]: value };
        pendingEditsRef.current.set(uid, { uid, supplement, excluded: l.excluded });
        return { ...l, supplement };
      });
      return { ...prev, lines };
    });
    scheduleFlush();
  }, [scheduleFlush]);

  const toggleExclude = useCallback((uid: string) => {
    setBatch((prev) => {
      if (!prev) return prev;
      const lines = prev.lines.map((l) => {
        if (l.uid !== uid) return l;
        const excluded = !l.excluded;
        pendingEditsRef.current.set(uid, { uid, supplement: l.supplement, excluded });
        return { ...l, excluded };
      });
      return { ...prev, lines };
    });
    scheduleFlush();
  }, [scheduleFlush]);

  const addTargets = useCallback(async (ids: string[]) => {
    const cur = batchRef.current;
    if (!cur || !batchId || ids.length === 0) return;
    setSaving(true);
    try {
      const isEv = cur.kind === 'ACQ' || cur.kind === 'LOSE';
      const body = isEv ? { version: cur.version, add_event_ids: ids } : { version: cur.version, add_uids: ids };
      const res = await apiFetch(`/api/hr/filing/batches/${batchId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!mountedRef.current) return;
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        if (errJson.code === 'VERSION_CONFLICT') setConflict(true);
        else setError(errJson.code || 'ADD_FAILED');
        return;
      }
      setBatch(await res.json());
      setSavedAt(formatKstTime(new Date()));
      await runValidate(batchId);
    } catch {
      if (mountedRef.current) setError('ADD_FAILED');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }, [batchId, runValidate]);

  const reload = useCallback(async () => {
    if (batchId) await loadData(batchId);
  }, [batchId, loadData]);

  return { batch, form, validation, saving, savedAt, conflict, error, edit, toggleExclude, addTargets, reload };
}
