import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { canActOnCurrentStep, isUserStepProcessed } from '@/lib/approval/lineHelpers';
import { toast } from 'sonner';
import type { MobileApprovalDoc, ClassifiedDocs, ApprovalTab } from '@/app/[lang]/mobile/approval/types';
import {
  processMobileApprovalAction,
  type ProcessActionResult,
} from '@/app/[lang]/mobile/approval/approvalActionHelper';

export type { MobileApprovalDoc, ClassifiedDocs, ApprovalTab, ProcessActionResult };
export { processMobileApprovalAction };

export function classifyApprovalDocs(
  docs: MobileApprovalDoc[],
  userUid: string,
  userRank?: string,
  userRole?: string
): ClassifiedDocs {
  const pending: MobileApprovalDoc[] = [];
  const my: MobileApprovalDoc[] = [];
  const completed: MobileApprovalDoc[] = [];

  for (const doc of docs) {
    const isMyDrafter =
      doc.requester_uid === userUid || doc.uid === userUid || doc.drafter_uid === userUid;
    if (isMyDrafter) my.push(doc);

    const line = Array.isArray(doc.approval_line) ? doc.approval_line : [];
    const idx = doc.current_step_index ?? 0;
    const curStep = line[idx] as { status?: string; mode?: string } | undefined;
    const isStepDone = curStep?.status === 'APPROVED';

    if (!isStepDone && canActOnCurrentStep(doc, userUid, userRank, userRole)) {
      pending.push(doc);
    } else {
      const hasProcessed = line.some((s) => isUserStepProcessed(s, userUid));
      const isFinal =
        doc.status === 'APPROVED' || doc.status === 'REJECTED' || doc.status === 'WITHDRAWN';
      if (hasProcessed || (isMyDrafter && isFinal)) completed.push(doc);
    }
  }
  return { pending, my, completed };
}

export function useMobileApproval(initialDocId?: string | null) {
  const { appUser, currentUser } = useAuth();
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

  const getAuthToken = useCallback(async () => {
    try {
      return (await currentUser?.getIdToken()) || undefined;
    } catch {
      return undefined;
    }
  }, [currentUser]);

  const fetchDocs = useCallback(async () => {
    if (!appUser?.company_code || !appUser?.uid) return;
    setLoading(true);
    setError(null);
    try {
      const now = new Date();
      const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const token = await getAuthToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`/api/approval/docs?month=${month}&pending=1&slim=1`, { headers });
      if (!res.ok) throw new Error(`목록 조회 실패 (${res.status})`);
      const data = await res.json();
      setIsTruncated(Boolean(data?.truncated));
      setDocs(Array.isArray(data?.docs) ? data.docs : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code, appUser?.uid, getAuthToken]);

  const openDetail = useCallback(async (id: string, colName?: string) => {
    setSelectedDocId(id);
    setDetailLoading(true);
    try {
      const token = await getAuthToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const col = colName || 'Approvals';
      const res = await fetch(`/api/approval/doc?id=${id}&collection=${col}`, { headers });
      if (!res.ok) throw new Error('문서를 불러올 수 없습니다.');
      const data = await res.json();
      setSelectedDoc(data.doc || null);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : '상세 조회 실패');
      setSelectedDoc(null);
    } finally {
      setDetailLoading(false);
    }
  }, [getAuthToken]);

  const closeDetail = useCallback(() => {
    setSelectedDocId(null);
    setSelectedDoc(null);
  }, []);

  useEffect(() => {
    fetchDocs();
  }, [fetchDocs]);

  useEffect(() => {
    if (initialDocId) openDetail(initialDocId);
  }, [initialDocId, openDetail]);

  const classified = useMemo(() => {
    if (!appUser?.uid) return { pending: [], my: [], completed: [] };
    return classifyApprovalDocs(docs, appUser.uid, appUser.rank ?? undefined, appUser.role ?? undefined);
  }, [docs, appUser?.uid, appUser?.rank, appUser?.role]);

  const filteredDocs = useMemo(() => {
    const list = classified[activeTab];
    if (!searchQuery.trim()) return list;
    const q = searchQuery.trim().toLowerCase();
    return list.filter((d) => {
      const t = (d.title || '').toLowerCase();
      const req = (d.requester_name || '').toLowerCase();
      return t.includes(q) || req.includes(q);
    });
  }, [classified, activeTab, searchQuery]);

  const processAction = useCallback(async (
    act: 'APPROVED' | 'REJECTED',
    comment?: string,
    signatureDataUrl?: string
  ) => {
    if (!selectedDoc) return { success: false };
    setProcessing(true);
    try {
      const token = await getAuthToken();
      const res = await processMobileApprovalAction(selectedDoc, act, {
        comment,
        signatureDataUrl,
        token,
        onAlreadyProcessed: () => {
          closeDetail();
          fetchDocs();
        },
      });
      if (res.success) {
        if (res.stepDone === false) {
          toast.success('승인되었습니다 (합의 진행 중)');
          await openDetail(selectedDoc.id, selectedDoc.collection);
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
  }, [selectedDoc, getAuthToken, closeDetail, fetchDocs, openDetail]);

  return {
    docs,
    classified,
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    filteredDocs,
    loading,
    error,
    refetch: fetchDocs,
    selectedDocId,
    selectedDoc,
    detailLoading,
    openDetail,
    closeDetail,
    processAction,
    processing,
    isTruncated,
  };
}
