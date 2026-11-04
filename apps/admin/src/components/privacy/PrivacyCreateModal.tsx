'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
  getToken: () => Promise<string | undefined>;
}

export default function PrivacyCreateModal({ isOpen, onClose, onCreated, getToken }: Props) {
  const [company_code, setCompanyCode] = useState('');
  const [type, setType] = useState('ACCESS');
  const [received_via, setReceivedVia] = useState<'EMAIL' | 'SUPPORT'>('SUPPORT');
  const [subject_name, setSubjectName] = useState('');
  const [subject_contact, setSubjectContact] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company_code.trim()) return toast.error('고객사 코드를 입력해주세요.');
    if (!subject_name.trim()) return toast.error('정보주체 이름을 입력해주세요.');
    if (!subject_contact.trim()) return toast.error('연락처 또는 이메일을 입력해주세요.');

    try {
      setLoading(true);
      const token = await getToken();
      const res = await fetch('/api/admin/privacy-requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          company_code: company_code.trim(),
          type,
          received_via,
          subject_name: subject_name.trim(),
          subject_contact: subject_contact.trim(),
          note: note.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || '접수에 실패했습니다.');
        return;
      }

      toast.success('개인정보 요구가 정상 접수되었습니다.');
      setCompanyCode('');
      setSubjectName('');
      setSubjectContact('');
      setNote('');
      onCreated();
      onClose();
    } catch {
      toast.error('네트워크 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="text-lg font-bold">개인정보 요구 대리 접수 (지원/이메일)</h2>
          <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">✕</button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-sm">
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">고객사 코드</label>
            <input
              type="text"
              required
              placeholder="예: COMP_001"
              value={company_code}
              onChange={(e) => setCompanyCode(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">요구 유형</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent"
              >
                <option value="ACCESS">열람 (ACCESS)</option>
                <option value="CORRECTION">정정 (CORRECTION)</option>
                <option value="DELETION">삭제·파기 (DELETION)</option>
                <option value="SUSPENSION">처리정지 (SUSPENSION)</option>
                <option value="WITHDRAW_CONSENT">동의철회 (WITHDRAW_CONSENT)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">접수 경로</label>
              <select
                value={received_via}
                onChange={(e) => setReceivedVia(e.target.value as 'EMAIL' | 'SUPPORT')}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent"
              >
                <option value="SUPPORT">고객센터 지원 (SUPPORT)</option>
                <option value="EMAIL">이메일 (EMAIL)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">정보주체 이름</label>
            <input
              type="text"
              required
              placeholder="예: 홍길동 (첫 글자만 마스킹 보관됨)"
              value={subject_name}
              onChange={(e) => setSubjectName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">연락 수단 (전화/이메일)</label>
            <input
              type="text"
              required
              placeholder="예: 010-1234-5678 (단방향 해시로만 보관됨)"
              value={subject_contact}
              onChange={(e) => setSubjectContact(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">접수 메모 (선택)</label>
            <textarea
              rows={2}
              placeholder="요구 세부 내용 및 요청 사항 메모"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? '접수 처리중...' : '요구 등록'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
