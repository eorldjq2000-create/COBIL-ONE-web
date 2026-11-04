'use client';

import React, { useState, useEffect } from 'react';
import { StatutoryVersionTable } from './components/StatutoryVersionTable';
import { StatutoryDraftForm } from './components/StatutoryDraftForm';
import { StatutoryPreviewTable } from './components/StatutoryPreviewTable';
import type {
  StatutoryKind,
  StatutoryVersionDoc,
  StatutoryPreviewItem,
} from '@/lib/statutory/types';

const KIND_TABS: Array<{ kind: StatutoryKind; label: string }> = [
  { kind: 'nps', label: '국민연금' },
  { kind: 'nhis', label: '건강보험' },
  { kind: 'ei', label: '고용보험' },
  { kind: 'min_wage', label: '최저임금' },
  { kind: 'income_tax_table', label: '간이세액표' },
  { kind: 'year_end', label: '연말정산' },
  { kind: 'ica', label: '산재보험' },
];

export default function StatutoryRatesPage() {
  const [selectedKind, setSelectedKind] = useState<StatutoryKind>('nps');
  const [versions, setVersions] = useState<StatutoryVersionDoc[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [preview, setPreview] = useState<StatutoryPreviewItem[]>([]);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  async function loadVersions(kind: StatutoryKind) {
    setIsLoading(true);
    setAlert(null);
    try {
      const res = await fetch(`/api/admin/statutory-rates?kind=${kind}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('admin_token') || ''}`,
        },
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.versions)) {
        setVersions(data.versions);
      } else {
        setVersions([]);
      }
    } catch {
      setVersions([]);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadVersions(selectedKind);
    setPreview([]);
  }, [selectedKind]);

  async function handlePreview(payload: any) {
    setIsPreviewing(true);
    setAlert(null);
    try {
      const res = await fetch('/api/admin/statutory-rates/preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('admin_token') || ''}`,
        },
        body: JSON.stringify({ kind: selectedKind, payload }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.preview)) {
        setPreview(data.preview);
        setAlert({ type: 'success', message: '샘플 급여 5건 계산 비교가 완료되었습니다.' });
      } else {
        setAlert({ type: 'error', message: data.error || '미리보기 계산 실패' });
      }
    } catch {
      setAlert({ type: 'error', message: '미리보기 요청 중 통신 오류가 발생했습니다.' });
    } finally {
      setIsPreviewing(false);
    }
  }

  async function handlePublish(draft: { effective_from: string; source_url?: string; payload: any }) {
    if (!confirm(`${draft.effective_from} 일자 요율 버전을 발행하시겠습니까? 발행 후에는 수정할 수 없습니다.`)) {
      return;
    }
    setIsPublishing(true);
    setAlert(null);
    try {
      const res = await fetch('/api/admin/statutory-rates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('admin_token') || ''}`,
        },
        body: JSON.stringify({
          kind: selectedKind,
          effective_from: draft.effective_from,
          source_url: draft.source_url,
          payload: draft.payload,
        }),
      });
      const data = await res.json();
      if (res.status === 201 && data.success) {
        setAlert({ type: 'success', message: '새 법정 요율 버전이 성공적으로 발행되었습니다.' });
        loadVersions(selectedKind);
      } else {
        setAlert({ type: 'error', message: data.error || '요율 버전 발행 실패' });
      }
    } catch {
      setAlert({ type: 'error', message: '발행 요청 중 네트워크 오류가 발생했습니다.' });
    } finally {
      setIsPublishing(false);
    }
  }

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">법정 요율표 관리</h1>
        <p className="text-sm text-gray-600 mt-1">
          4대보험 요율, 간이세액표, 최저임금 등 법정 기준값을 적용 시작일 기준 버전으로 관리하고 공식 발행합니다.
        </p>
      </div>

      {alert && (
        <div
          className={`p-4 rounded-md text-sm ${
            alert.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {alert.message}
        </div>
      )}

      <div className="border-b border-gray-200">
        <nav className="flex space-x-4">
          {KIND_TABS.map((tab) => {
            const isActive = selectedKind === tab.kind;
            return (
              <button
                key={tab.kind}
                onClick={() => setSelectedKind(tab.kind)}
                className={`py-2 px-3 text-sm font-medium border-b-2 ${
                  isActive
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-6">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 mb-3">발행 이력 (불변 원장)</h2>
          <StatutoryVersionTable versions={versions} isLoading={isLoading} />
        </div>

        <div>
          <StatutoryDraftForm
            kind={selectedKind}
            onPreview={handlePreview}
            onPublish={handlePublish}
            isPublishing={isPublishing}
            isPreviewing={isPreviewing}
          />
        </div>

        <StatutoryPreviewTable preview={preview} />
      </div>
    </div>
  );
}
