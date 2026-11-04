"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { AlertTriangle, Plus, Play, RefreshCw } from 'lucide-react';

interface Incident {
  id: string;
  title: string;
  description?: string;
  started_at: string;
  ended_at: string;
  duration_hours: number;
  exempt_reason?: string | null;
  calculated_days: number;
  status: string;
  compensated_count: number;
  created_by: string;
}

const EMPTY_FORM = { title: '', started_at: '', ended_at: '', exempt_reason: '', description: '' };

export default function IncidentsPage() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [compensating, setCompensating] = useState<string | null>(null);
  const [compensateResult, setCompensateResult] = useState<Record<string, any>>({});

  const fetchIncidents = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/incidents');
      const data = await res.json();
      if (data.incidents) setIncidents(data.incidents);
    } catch {
      setError('장애 목록을 불러오지 못했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchIncidents();
  }, [fetchIncidents]);

  const handleCreate = async () => {
    setError(null);
    if (!form.title.trim() || !form.started_at || !form.ended_at) {
      setError('제목, 시작 시각, 종료 시각은 필수입니다.');
      return;
    }
    setIsCreating(true);
    try {
      const res = await fetch('/api/admin/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || '등록 실패');
      } else {
        setShowForm(false);
        setForm(EMPTY_FORM);
        await fetchIncidents();
      }
    } catch {
      setError('네트워크 오류');
    } finally {
      setIsCreating(false);
    }
  };

  const handleCompensate = async (incidentId: string, cursor?: string) => {
    setCompensating(incidentId);
    try {
      const res = await fetch(`/api/admin/incidents/${incidentId}/compensate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cursor ? { cursor } : {}),
      });
      const data = await res.json();
      setCompensateResult((prev) => ({ ...prev, [incidentId]: data }));
      if (!res.ok) {
        setError(data.error || '보상 실행 실패');
      } else if (data.next_cursor) {
        await handleCompensate(incidentId, data.next_cursor);
      } else {
        await fetchIncidents();
      }
    } catch {
      setError('보상 처리 중 오류');
    } finally {
      setCompensating(null);
    }
  };

  return (
    <div className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-6 pb-20">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <AlertTriangle className="w-6 h-6 text-amber-500" />
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">장애 관리</h1>
            <p className="text-xs text-neutral-500 mt-0.5">장애 등록 및 무상기간 보상 실행</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={fetchIncidents} className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <RefreshCw className="w-4 h-4 text-neutral-500" />
          </button>
          <button onClick={() => { setShowForm(true); setError(null); }} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-sm">
            <Plus className="w-4 h-4" /> 장애 등록
          </button>
        </div>
      </header>

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 p-3 rounded-lg border border-red-200">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {showForm && (
        <section className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
          <h2 className="font-bold text-neutral-900 dark:text-white">새 장애 등록</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2 space-y-1">
              <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">제목 *</label>
              <input type="text" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black" placeholder="예: 서버 응답 지연 장애" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">시작 시각 (KST) *</label>
              <input type="datetime-local" value={form.started_at} onChange={(e) => setForm((f) => ({ ...f, started_at: e.target.value }))} className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">종료 시각 (KST) *</label>
              <input type="datetime-local" value={form.ended_at} onChange={(e) => setForm((f) => ({ ...f, ended_at: e.target.value }))} className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">제외 사유 (있으면 보상 0일)</label>
              <input type="text" value={form.exempt_reason} onChange={(e) => setForm((f) => ({ ...f, exempt_reason: e.target.value }))} className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black" placeholder="예: 사전 공지 점검 / 고객 귀책" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">설명 (선택)</label>
              <input type="text" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black" />
            </div>
          </div>
          <div className="flex gap-2 justify-end pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <button onClick={() => { setShowForm(false); setError(null); }} className="px-4 py-2 text-sm rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800">취소</button>
            <button onClick={handleCreate} disabled={isCreating} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-sm disabled:opacity-50">{isCreating ? '등록 중...' : '등록'}</button>
          </div>
        </section>
      )}

      {isLoading ? (
        <div className="animate-pulse text-sm text-neutral-500 p-8 text-center">장애 목록 불러오는 중...</div>
      ) : incidents.length === 0 ? (
        <div className="text-center text-neutral-500 p-12 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">등록된 장애가 없습니다.</div>
      ) : (
        <div className="space-y-3">
          {incidents.map((inc) => (
            <div key={inc.id} className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-5">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-neutral-900 dark:text-white">{inc.title}</span>
                    {inc.exempt_reason && <span className="px-2 py-0.5 text-xs bg-neutral-100 dark:bg-neutral-800 rounded-full text-neutral-500">제외: {inc.exempt_reason}</span>}
                    <span className={`px-2 py-0.5 text-xs rounded-full font-bold ${inc.calculated_days > 0 ? 'bg-amber-100 dark:bg-amber-950/30 text-amber-700' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500'}`}>
                      {inc.calculated_days}일 보상
                    </span>
                  </div>
                  <div className="text-xs text-neutral-500 space-x-3">
                    <span>지속: {inc.duration_hours.toFixed(2)}시간</span>
                    <span>시작: {new Date(inc.started_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</span>
                    <span>종료: {new Date(inc.ended_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</span>
                  </div>
                  {compensateResult[inc.id] && (
                    <div className="text-xs text-green-600 dark:text-green-400 mt-1">
                      보상 완료: {compensateResult[inc.id].compensated ?? 0}곳 / 건너뜀: {compensateResult[inc.id].skipped ?? 0}곳
                    </div>
                  )}
                </div>
                <div className="shrink-0">
                  <button onClick={() => handleCompensate(inc.id)} disabled={compensating === inc.id || inc.calculated_days === 0} className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white font-bold rounded-lg text-sm transition-colors">
                    <Play className="w-4 h-4" /> {compensating === inc.id ? '보상 중...' : '보상 실행'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
