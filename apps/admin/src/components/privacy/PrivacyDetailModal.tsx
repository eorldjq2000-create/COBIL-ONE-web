'use client';

import React, { useState } from 'react';
import { PrivacyRequest, ALLOWED_TRANSITIONS, PrivacyRequestStatus } from '@/lib/privacy';
import { toast } from 'sonner';

interface Props {
  request: PrivacyRequest | null;
  onClose: () => void;
  onUpdated: () => void;
  getToken: () => Promise<string | undefined>;
}

const ACTION_LABELS: Record<string, string> = {
  FORWARDED: '고객사 전달',
  IN_PROGRESS: '처리 착수',
  DONE: '처리 완료',
  REJECTED: '반려',
};

export default function PrivacyDetailModal({ request, onClose, onUpdated, getToken }: Props) {
  const [note, setNote] = useState('');
  const [resultNote, setResultNote] = useState('');
  const [loading, setLoading] = useState(false);

  if (!request) return null;

  const nextAllowed = ALLOWED_TRANSITIONS[request.status] || [];

  const handleTransition = async (nextStatus: PrivacyRequestStatus) => {
    try {
      setLoading(true);
      const token = await getToken();
      const res = await fetch(`/api/admin/privacy-requests/${request.id}/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          next_status: nextStatus,
          note: note.trim() || undefined,
          result_note: resultNote.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || '상태 변경에 실패했습니다.');
        return;
      }

      toast.success(`상태가 '${ACTION_LABELS[nextStatus] || nextStatus}'(으)로 변경되었습니다.`);
      setNote('');
      setResultNote('');
      onUpdated();
      onClose();
    } catch {
      toast.error('네트워크 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="text-lg font-bold">개인정보 요구 상세 및 상태 전이</h2>
          <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">✕</button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 text-sm">
          <div className="grid grid-cols-2 gap-4 bg-neutral-50 dark:bg-neutral-800/50 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800">
            <div><span className="text-neutral-500">요구 ID:</span> <span className="font-mono">{request.id}</span></div>
            <div><span className="text-neutral-500">고객사 코드:</span> <span className="font-mono">{request.company_code}</span></div>
            <div><span className="text-neutral-500">요구 유형:</span> <span className="font-semibold">{request.type}</span></div>
            <div><span className="text-neutral-500">정보주체 식별:</span> <span className="font-mono">{request.subject_ref}</span></div>
            <div>
              <span className="text-neutral-500">접수일시 (KST):</span>{' '}
              {new Date(request.received_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
            </div>
            <div>
              <span className="text-neutral-500">처리 기한 (KST):</span>{' '}
              {new Date(request.due_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}
            </div>
          </div>

          <div>
            <h3 className="font-bold text-neutral-800 dark:text-neutral-200 mb-3">처리 이력 (Append-only Timeline)</h3>
            <div className="space-y-3 border-l-2 border-neutral-300 dark:border-neutral-700 pl-4 ml-2">
              {request.history?.map((h, idx) => (
                <div key={idx} className="relative">
                  <div className="absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full bg-blue-600" />
                  <div className="flex items-center gap-2 text-xs text-neutral-500">
                    <span className="font-semibold text-neutral-700 dark:text-neutral-300">{h.action}</span>
                    <span>•</span>
                    <span>{h.by}</span>
                    <span>•</span>
                    <span>{new Date(h.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</span>
                  </div>
                  {h.note && <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800 p-2 rounded">{h.note}</p>}
                </div>
              ))}
            </div>
          </div>

          {nextAllowed.length > 0 ? (
            <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4 space-y-3">
              <h3 className="font-bold text-neutral-800 dark:text-neutral-200">다음 상태로 변경</h3>
              <input
                type="text"
                placeholder="처리 메모 입력 (선택)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent"
              />
              <input
                type="text"
                placeholder="최종 처리 결과 내용 (완료/반려 시 기록)"
                value={resultNote}
                onChange={(e) => setResultNote(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent"
              />
              <div className="flex gap-2 pt-1">
                {nextAllowed.map((status) => (
                  <button
                    key={status}
                    disabled={loading}
                    onClick={() => handleTransition(status)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition"
                  >
                    {ACTION_LABELS[status] || status} 진행
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-3 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 rounded-lg text-xs">
              이 요구 건은 최종 종결({request.status})되어 더 이상 상태를 변경할 수 없습니다.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
