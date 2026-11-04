'use client';

import { useState, useEffect, useCallback } from 'react';
import { Calendar, Eye, X, AlertCircle } from 'lucide-react';
import { MaintenanceSchedule } from '../../app/api/admin/system/scheduleValidation';
import { MaintenancePreviewTab } from './MaintenancePreviewTab';
import { MaintenanceScheduleForm } from './MaintenanceScheduleForm';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  isMaintenance?: boolean;
}

export function MaintenanceScheduleModal({ isOpen, onClose }: Props) {
  const [tab, setTab] = useState<'schedules' | 'preview'>('schedules');
  const [schedules, setSchedules] = useState<MaintenanceSchedule[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [message, setMessage] = useState('시스템 정기 점검 중입니다.');
  const [noticeHours, setNoticeHours] = useState(24);
  const [previewMsg, setPreviewMsg] = useState('시스템 정기 점검 중입니다.');

  const fetchSchedules = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/system/schedules');
      if (res.ok) {
        const data = await res.json();
        setSchedules(data.schedules || []);
      }
    } catch {
      setErrorMsg('일정 목록을 불러오지 못했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) fetchSchedules();
  }, [isOpen, fetchSchedules]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!startsAt || !endsAt) {
      setErrorMsg('시작 시각과 종료 시각을 모두 입력하세요.');
      return;
    }
    try {
      const res = await fetch('/api/admin/system/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          starts_at: new Date(startsAt).toISOString(),
          ends_at: new Date(endsAt).toISOString(),
          message,
          notice_hours_before: Number(noticeHours),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.error || '예약 등록에 실패했습니다.');
        return;
      }
      setStartsAt('');
      setEndsAt('');
      await fetchSchedules();
    } catch {
      setErrorMsg('서버와 통신 중 오류가 발생했습니다.');
    }
  };

  const handleCancel = async (id: string) => {
    if (!confirm('해당 점검 예약을 취소하시겠습니까?')) return;
    try {
      const res = await fetch('/api/admin/system/schedules', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (res.ok) await fetchSchedules();
    } catch {
      setErrorMsg('취소 처리 중 오류가 발생했습니다.');
    }
  };

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    } catch {
      return iso;
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-2xl max-w-2xl w-full p-6 border border-gray-200 dark:border-neutral-800 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b pb-3 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">점검 예약 및 고객 화면 미리보기</h2>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex gap-2 border-b dark:border-neutral-800 pb-2">
          <button
            onClick={() => setTab('schedules')}
            className={`px-3 py-1.5 text-sm font-semibold rounded-lg ${tab === 'schedules' ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-gray-300'}`}
          >
            예약 관리
          </button>
          <button
            onClick={() => setTab('preview')}
            className={`px-3 py-1.5 text-sm font-semibold rounded-lg flex items-center gap-1.5 ${tab === 'preview' ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-gray-300'}`}
          >
            <Eye className="w-4 h-4" /> 고객 화면 미리보기
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 text-sm bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {errorMsg}
          </div>
        )}

        {tab === 'schedules' ? (
          <div className="space-y-4">
            <MaintenanceScheduleForm
              startsAt={startsAt}
              endsAt={endsAt}
              message={message}
              noticeHours={noticeHours}
              onStartsAtChange={setStartsAt}
              onEndsAtChange={setEndsAt}
              onMessageChange={setMessage}
              onNoticeHoursChange={setNoticeHours}
              onSubmit={handleCreate}
            />

            <div className="space-y-2">
              <h3 className="text-sm font-bold text-gray-800 dark:text-gray-200">등록된 예약 목록</h3>
              {isLoading ? (
                <p className="text-xs text-gray-500">불러오는 중...</p>
              ) : schedules.length === 0 ? (
                <p className="text-xs text-gray-400 py-4 text-center">등록된 점검 예약이 없습니다.</p>
              ) : (
                <div className="space-y-2">
                  {schedules.map((s) => (
                    <div key={s.id} className="p-3 border rounded-lg dark:border-neutral-800 flex items-center justify-between text-xs">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${s.status === 'ACTIVE' ? 'bg-red-100 text-red-700' : s.status === 'SCHEDULED' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>{s.status}</span>
                          <span className="font-semibold text-gray-900 dark:text-white">{formatDate(s.starts_at)} ~ {formatDate(s.ends_at)}</span>
                        </div>
                        <p className="text-gray-500 dark:text-gray-400">{s.message}</p>
                      </div>
                      {(s.status === 'SCHEDULED' || s.status === 'ACTIVE') && (
                        <button onClick={() => handleCancel(s.id)} className="px-2.5 py-1 text-red-600 hover:bg-red-50 rounded border border-red-200 dark:border-red-800 font-semibold">취소</button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <MaintenancePreviewTab previewMsg={previewMsg} onPreviewMsgChange={setPreviewMsg} />
        )}
      </div>
    </div>
  );
}
