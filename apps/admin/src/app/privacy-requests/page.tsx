'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { auth } from '@/lib/firebase';
import { PrivacyRequest } from '@/lib/privacy';
import { getRemainingDaysKST } from '@/lib/privacy/deadline';
import PrivacyRequestTable from '@/components/privacy/PrivacyRequestTable';
import PrivacyDetailModal from '@/components/privacy/PrivacyDetailModal';
import PrivacyCreateModal from '@/components/privacy/PrivacyCreateModal';
import DestructionCertificateModal from '@/components/privacy/DestructionCertificateModal';
import DpaConsentModal from '@/components/privacy/DpaConsentModal';
import { toast } from 'sonner';

export default function PrivacyRequestsPage() {
  const [requests, setRequests] = useState<PrivacyRequest[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'URGENT' | 'DONE' | 'REJECTED'>('ALL');
  const [loading, setLoading] = useState(true);
  const [selectedReq, setSelectedReq] = useState<PrivacyRequest | null>(null);
  const [certReq, setCertReq] = useState<PrivacyRequest | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [dpaOpen, setDpaOpen] = useState(false);

  const getToken = useCallback(async () => {
    return await auth.currentUser?.getIdToken();
  }, []);

  const fetchRequests = useCallback(async () => {
    try {
      setLoading(true);
      const token = await getToken();
      const res = await fetch('/api/admin/privacy-requests', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || '목록을 불러오지 못했습니다.');
        return;
      }
      const data = await res.json();
      setRequests(data.requests || []);
    } catch {
      toast.error('네트워크 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    const unsub = auth.onAuthStateChanged((user) => {
      if (user) {
        fetchRequests();
      }
    });
    return () => unsub();
  }, [fetchRequests]);

  const filtered = requests.filter((r) => {
    if (filter === 'ACTIVE') return r.status === 'RECEIVED' || r.status === 'FORWARDED' || r.status === 'IN_PROGRESS';
    if (filter === 'URGENT') return (r.status !== 'DONE' && r.status !== 'REJECTED') && getRemainingDaysKST(r.due_at) <= 1;
    if (filter === 'DONE') return r.status === 'DONE';
    if (filter === 'REJECTED') return r.status === 'REJECTED';
    return true;
  });

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">개인정보 요구 처리함</h1>
          <p className="text-sm text-neutral-500 mt-1">
            위탁약정 제9조 및 법정 10일 기한 준수를 위한 정보주체 요구 접수·이력 관리
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setDpaOpen(true)}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
          >
            DPA 동의 이력
          </button>
          <button
            onClick={() => setCreateOpen(true)}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition"
          >
            + 요구 대리 접수
          </button>
          <button
            onClick={fetchRequests}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
          >
            새로고침
          </button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-3 text-xs font-medium">
        {(['ALL', 'ACTIVE', 'URGENT', 'DONE', 'REJECTED'] as const).map((tab) => {
          const labels: Record<string, string> = {
            ALL: '전체',
            ACTIVE: '미종결 처리중',
            URGENT: '긴급 (D-1·초과)',
            DONE: '완료',
            REJECTED: '반려',
          };
          const isActive = filter === tab;
          return (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-lg transition ${
                isActive
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-bold'
                  : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {labels[tab]}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="p-12 text-center text-sm text-neutral-500">목록을 불러오고 있습니다...</div>
      ) : (
        <PrivacyRequestTable
          requests={filtered}
          onSelectRequest={setSelectedReq}
          onIssueCertificate={setCertReq}
        />
      )}

      <PrivacyDetailModal
        request={selectedReq}
        onClose={() => setSelectedReq(null)}
        onUpdated={fetchRequests}
        getToken={getToken}
      />
      <PrivacyCreateModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={fetchRequests}
        getToken={getToken}
      />
      <DestructionCertificateModal
        request={certReq}
        onClose={() => setCertReq(null)}
        getToken={getToken}
      />
      <DpaConsentModal
        isOpen={dpaOpen}
        onClose={() => setDpaOpen(false)}
        getToken={getToken}
      />
    </div>
  );
}
