import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { canActOnCurrentStep, isUserStepProcessed } from '@/lib/approval/lineHelpers';
import { toast } from 'sonner';
import { v2Fetch } from '@/lib/v2/client';
import type { MobileApprovalDoc, ClassifiedDocs, ApprovalTab } from '@/app/[lang]/mobile/approval/types';
import { processMobileApprovalAction, type ProcessActionResult } from '@/app/[lang]/mobile/approval/approvalActionHelper';

export type { MobileApprovalDoc, ClassifiedDocs, ApprovalTab, ProcessActionResult };
export { processMobileApprovalAction };

export function classifyApprovalDocs(docs: MobileApprovalDoc[], uid: string, rank?: string, role?: string): ClassifiedDocs {
  const pending: MobileApprovalDoc[] = [], my: MobileApprovalDoc[] = [], completed: MobileApprovalDoc[] = [];
  for (const doc of docs) {
    if (doc.requester_uid === uid || doc.uid === uid || doc.drafter_uid === uid) my.push(doc);
    const line = Array.isArray(doc.approval_line) ? doc.approval_line : [];
    const idx = doc.current_step_index ?? 0;
    const cur = line[idx] as { status?: string } | undefined;
    if (cur?.status !== 'APPROVED' && canActOnCurrentStep(doc, uid, rank, role)) {
      pending.push(doc);
    } else {
      const has = line.some((s) => isUserStepProcessed(s, uid));
      const fin = doc.status === 'APPROVED' || doc.status === 'REJECTED' || doc.status === 'WITHDRAWN';
      if (has || (my.includes(doc) && fin)) completed.push(doc);
    }
  }
  return { pending, my, completed };
}

export function useMobileApproval(initialDocId?: string | null) {
  const { appUser } = useAuth();
  const companyCode: string | undefined = appUser?.company_code || undefined;
  const userUid: string | undefined = appUser?.member_id || undefined;
  const branch: string | undefined = appUser?.branch || undefined;
  const userName = (appUser as unknown as { name?: string })?.name;

  const [docs, setDocs] = useState<MobileApprovalDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ApprovalTab>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(initialDocId || null);
  const [selectedDoc, setSelectedDoc] = useState<MobileApprovalDoc | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [isTruncated, setIsTruncated] = useState(false);

  const idemKeysRef = useRef<Map<string, string>>(new Map());
  const getIdemKey = useCallback((instId: string, act: string) => {
    const k = `${instId}:${act}`;
    if (!idemKeysRef.current.has(k)) idemKeysRef.current.set(k, globalThis.crypto?.randomUUID?.() || String(Date.now()));
    return idemKeysRef.current.get(k)!;
  }, []);

  const fetchDocs = useCallback(async () => {
    if (!companyCode || !userUid) return;
    setLoading(true);
    setError(null);
    try {
      const res = await v2Fetch<{ rows: any[] }>('/api/v2/engines/approval/inbox', { companyId: companyCode, branchId: branch });
      const rows = Array.isArray(res?.rows) ? res.rows : [];
      setDocs(rows.map((r: any) => ({
        id: r.id || r.instance_id,
        instance_id: r.instance_id || r.id,
        row_version: typeof r.row_version === 'number' ? r.row_version : 0,
        expected_version: typeof r.row_version === 'number' ? r.row_version : 0,
        title: r.title || `${r.document_type || '결재'} #${(r.document_id || r.instance_id || '').slice(0, 8)}`,
        content: r.content || '',
        doc_type: r.document_type,
        status: r.status || 'PENDING',
        requester_uid: r.requester_id,
        requester_name: r.requester_name || '기안자',
        amount: r.amount ?? null,
        created_at: r.activated_at || r.created_at || new Date().toISOString(),
        current_step_index: typeof r.step_no === 'number' ? r.step_no - 1 : 0,
        approval_line: r.approval_line || [{ uid: userUid, name: userName || '나', status: 'PENDING' }],
        ...r,
      })));
      setIsTruncated(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [companyCode, userUid, branch, userName]);

  const openDetail = useCallback(async (id: string, _colName?: string) => {
    setSelectedDocId(id);
    setDetailLoading(true);
    try {
      const found = docs.find((d) => d.id === id || d.instance_id === id);
      if (found) setSelectedDoc(found);
      const instId = String(found?.instance_id || id);
      try {
        const detail = await v2Fetch<any>(`/api/v2/r/approval-instances/${encodeURIComponent(instId)}`, { companyId: companyCode, branchId: branch });
        if (detail) setSelectedDoc((p) => ({ ...(p || {}), ...detail, instance_id: detail.id || instId, row_version: detail.row_version ?? p?.row_version ?? 0 } as MobileApprovalDoc));
      } catch {
        if (!found) throw new Error('문서를 불러올 수 없습니다.');
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : '상세 조회 실패');
      if (!docs.some((d) => d.id === id || d.instance_id === id)) setSelectedDoc(null);
    } finally {
      setDetailLoading(false);
    }
  }, [docs, companyCode, branch]);

  const closeDetail = useCallback(() => { setSelectedDocId(null); setSelectedDoc(null); }, []);

  useEffect(() => { fetchDocs(); }, [fetchDocs]);
  useEffect(() => { if (initialDocId) openDetail(initialDocId); }, [initialDocId, openDetail]);

  const classified = useMemo(() => {
    if (!userUid) return { pending: [], my: [], completed: [] };
    return classifyApprovalDocs(docs, userUid, appUser?.rank ?? undefined, appUser?.role ?? undefined);
  }, [docs, userUid, appUser?.rank, appUser?.role]);

  const filteredDocs = useMemo(() => {
    const list = classified[activeTab];
    if (!searchQuery.trim()) return list;
    const q = searchQuery.trim().toLowerCase();
    return list.filter((d) => (d.title || '').toLowerCase().includes(q) || (d.requester_name || '').toLowerCase().includes(q));
  }, [classified, activeTab, searchQuery]);

  const processAction = useCallback(async (act: 'APPROVED' | 'REJECTED', comment?: string, sigUrl?: string) => {
    if (!selectedDoc) return { success: false };
    setProcessing(true);
    try {
      const instId = String(selectedDoc.instance_id || selectedDoc.id);
      const res = await processMobileApprovalAction(selectedDoc, act, {
        comment,
        signatureDataUrl: sigUrl,
        memberId: userUid,
        companyId: companyCode,
        branchId: branch,
        idempotencyKey: getIdemKey(instId, act === 'APPROVED' ? 'APPROVE' : 'REJECT'),
        onAlreadyProcessed: () => { closeDetail(); fetchDocs(); },
      });
      if (res.success) {
        if (res.stepDone === false) {
          toast.success('승인되었습니다 (합의 진행 중)');
          await openDetail(selectedDoc.id);
        } else {
          toast.success(act === 'REJECTED' ? '반려되었습니다.' : '결재가 완료되었습니다.');
          closeDetail();
        }
        await fetchDocs();
      }
      return res;
    } finally {
      setProcessing(false);
    }
  }, [selectedDoc, userUid, companyCode, branch, getIdemKey, closeDetail, fetchDocs, openDetail]);

  return {
    docs, classified, activeTab, setActiveTab, searchQuery, setSearchQuery, filteredDocs,
    loading, error, refetch: fetchDocs, selectedDocId, selectedDoc, detailLoading,
    openDetail, closeDetail, processAction, processing, isTruncated,
  };
}
