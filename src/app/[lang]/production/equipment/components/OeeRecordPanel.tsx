'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { toKstDateString } from '@/lib/kst';
import { toast } from 'sonner';
import { Activity, Save, History, CheckCircle2 } from 'lucide-react';

interface EquipmentItem { id: string; name?: string; equipment_name?: string; }
interface OeeRecordData {
  id?: string; date: string; equipment_id: string; equipment_name: string;
  availability: number; performance: number; quality: number; oeePercent: number; grade: string;
}

export default function OeeRecordPanel({ equipments }: { equipments: EquipmentItem[] }) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [selectedEqId, setSelectedEqId] = useState(equipments[0]?.id || '');
  const [date, setDate] = useState(toKstDateString());
  const [plannedMinutes, setPlannedMinutes] = useState('');
  const [downtimeMinutes, setDowntimeMinutes] = useState('0');
  const [microStopSum, setMicroStopSum] = useState<number | null>(null);
  const [idealCycleSeconds, setIdealCycleSeconds] = useState('');
  const [totalPieces, setTotalPieces] = useState('');
  const [goodPieces, setGoodPieces] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [records, setRecords] = useState<OeeRecordData[]>([]);
  const [lastSaved, setLastSaved] = useState<OeeRecordData | null>(null);

  useEffect(() => {
    if (!selectedEqId && equipments.length > 0) setSelectedEqId(equipments[0].id);
  }, [equipments, selectedEqId]);

  const loadRecentRecords = useCallback(async () => {
    try {
      const res = await apiFetch('/api/production/oee/records?days=7');
      if (res.ok) {
        const data = await res.json();
        setRecords(Array.isArray(data.records) ? data.records : []);
      }
    } catch {}
  }, [apiFetch]);

  useEffect(() => { loadRecentRecords(); }, [loadRecentRecords]);

  useEffect(() => {
    if (!selectedEqId || !date) return;
    let cancelled = false;
    apiFetch(`/api/production/oee/records?prefill=1&equipment_id=${encodeURIComponent(selectedEqId)}&date=${encodeURIComponent(date)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (cancelled || !d) return;
        setDowntimeMinutes(String(d.downtime_minutes ?? 0));
        setMicroStopSum(d.downtime_minutes ?? 0);
        setIdealCycleSeconds(d.ideal_cycle_seconds != null ? String(d.ideal_cycle_seconds) : '');
        setPlannedMinutes(d.planned_minutes != null ? String(d.planned_minutes) : '');
      }).catch(() => {});
    return () => { cancelled = true; };
  }, [selectedEqId, date, apiFetch]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEqId) { toast.error(t('설비를 선택해 주세요.')); return; }
    const planned = Number(plannedMinutes), downtime = Number(downtimeMinutes);
    const cycle = Number(idealCycleSeconds), total = Number(totalPieces), good = Number(goodPieces);
    if (isNaN(planned) || planned < 1 || isNaN(downtime) || isNaN(cycle) || cycle <= 0 || isNaN(total) || isNaN(good)) {
      toast.error(t('입력값을 확인해 주세요.'));
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await apiFetch('/api/production/oee/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ equipment_id: selectedEqId, date, planned_minutes: planned, downtime_minutes: downtime, ideal_cycle_seconds: cycle, total_pieces: total, good_pieces: good }),
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || t('저장 실패')); return; }
      toast.success(t('OEE 기록이 저장되었습니다.'));
      setLastSaved(data);
      loadRecentRecords();
    } catch {
      toast.error(t('저장 실패'));
    } finally { setIsSubmitting(false); }
  };

  const renderGrade = (g: string) => {
    if (g === 'WORLD_CLASS') return t('세계 최고 (World Class)');
    if (g === 'EXCELLENT') return t('우수 (Excellent)');
    if (g === 'NEEDS_IMPROVEMENT') return t('개선 필요 (Needs Improvement)');
    return t('보통 (Typical)');
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-5">
      <div className="flex items-center gap-2 border-b border-gray-100 dark:border-neutral-800 pb-3">
        <Activity className="w-5 h-5 text-indigo-500" />
        <h3 className="text-base font-bold text-gray-900 dark:text-neutral-100">{t('설비 OEE 종합 효율 기록')}</h3>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">{t('설비 선택')}</label>
            <select value={selectedEqId} onChange={e => setSelectedEqId(e.target.value)} className="w-full text-xs border border-gray-300 dark:border-neutral-700 rounded-lg p-2 bg-transparent text-gray-900 dark:text-neutral-100">
              {equipments.map(eq => <option key={eq.id} value={eq.id} className="dark:bg-neutral-900">{eq.name || eq.equipment_name || eq.id}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">{t('날짜')}</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full text-xs border border-gray-300 dark:border-neutral-700 rounded-lg p-2 bg-transparent text-gray-900 dark:text-neutral-100" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">{t('계획 가동 시간(분)')}</label>
            <input type="number" placeholder={t('계획 분')} value={plannedMinutes} onChange={e => setPlannedMinutes(e.target.value)} className="w-full text-xs border border-gray-300 dark:border-neutral-700 rounded-lg p-2 bg-transparent text-gray-900 dark:text-neutral-100" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-xs font-semibold text-gray-500">{t('비가동 시간(분)')}</label>
              {microStopSum != null && <span className="text-[11px] text-indigo-500 font-medium">{t('순간정지 기록 합계')}: {microStopSum}{t('분')}</span>}
            </div>
            <input type="number" value={downtimeMinutes} onChange={e => setDowntimeMinutes(e.target.value)} className="w-full text-xs border border-gray-300 dark:border-neutral-700 rounded-lg p-2 bg-transparent text-gray-900 dark:text-neutral-100" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">{t('이론 택트타임(초)')}</label>
            <input type="number" step="0.1" placeholder={t('단위당 초')} value={idealCycleSeconds} onChange={e => setIdealCycleSeconds(e.target.value)} className="w-full text-xs border border-gray-300 dark:border-neutral-700 rounded-lg p-2 bg-transparent text-gray-900 dark:text-neutral-100" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">{t('총 생산 수량')}</label>
            <input type="number" placeholder={t('총 생산 수량')} value={totalPieces} onChange={e => setTotalPieces(e.target.value)} className="w-full text-xs border border-gray-300 dark:border-neutral-700 rounded-lg p-2 bg-transparent text-gray-900 dark:text-neutral-100" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">{t('양품 수량')}</label>
            <input type="number" placeholder={t('양품 수량')} value={goodPieces} onChange={e => setGoodPieces(e.target.value)} className="w-full text-xs border border-gray-300 dark:border-neutral-700 rounded-lg p-2 bg-transparent text-gray-900 dark:text-neutral-100" />
          </div>
        </div>
        <div className="flex justify-end pt-1">
          <button type="submit" disabled={isSubmitting} className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow disabled:opacity-50">
            <Save className="w-3.5 h-3.5" />{isSubmitting ? t('저장 중...') : t('OEE 기록 저장')}
          </button>
        </div>
      </form>
      {lastSaved && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{lastSaved.equipment_name} ({lastSaved.date}): OEE {lastSaved.oeePercent}% ({renderGrade(lastSaved.grade)})</span>
          </div>
          <div className="flex gap-3 text-[11px]">
            <span>{t('가용률')}: {(lastSaved.availability * 100).toFixed(1)}%</span>
            <span>{t('성능')}: {(lastSaved.performance * 100).toFixed(1)}%</span>
            <span>{t('품질')}: {(lastSaved.quality * 100).toFixed(1)}%</span>
          </div>
        </div>
      )}
      <div className="space-y-2 pt-1">
        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-700 dark:text-neutral-300">
          <History className="w-4 h-4 text-gray-400" />
          <span>{t('최근 7일 기록')}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border border-gray-100 dark:border-neutral-800 rounded-lg overflow-hidden">
            <thead className="bg-gray-50 dark:bg-neutral-800/50 text-gray-500">
              <tr>
                <th className="p-2">{t('날짜')}</th><th className="p-2">{t('설비')}</th>
                <th className="p-2">{t('가용률')}</th><th className="p-2">{t('성능')}</th>
                <th className="p-2">{t('품질')}</th><th className="p-2 font-bold text-indigo-600">{t('OEE')}</th>
                <th className="p-2">{t('등급')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
              {records.length === 0 ? (
                <tr><td colSpan={7} className="p-4 text-center text-gray-400">{t('최근 7일간 OEE 기록이 없습니다.')}</td></tr>
              ) : (
                records.map(r => (
                  <tr key={r.id || `${r.equipment_id}_${r.date}`} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30">
                    <td className="p-2">{r.date}</td><td className="p-2 font-medium">{r.equipment_name || r.equipment_id}</td>
                    <td className="p-2">{(r.availability * 100).toFixed(1)}%</td><td className="p-2">{(r.performance * 100).toFixed(1)}%</td>
                    <td className="p-2">{(r.quality * 100).toFixed(1)}%</td><td className="p-2 font-bold text-indigo-600">{r.oeePercent}%</td>
                    <td className="p-2">{renderGrade(r.grade)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
