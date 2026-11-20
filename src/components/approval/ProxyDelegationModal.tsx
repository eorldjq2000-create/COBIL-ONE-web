"use client";

import React, { useState, useMemo } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useStaffManagement } from '@/hooks/useStaffManagement';
import { useProxyDelegations } from '@/hooks/approval/useProxyDelegations';
import { toKstDateString } from '@/lib/kst';
import { X, Calendar, UserCheck, Trash2 } from 'lucide-react';

interface ProxyDelegationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ProxyDelegationModal({ isOpen, onClose }: ProxyDelegationModalProps) {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const { staff } = useStaffManagement();
  const { delegations, loading, createDelegation, revokeDelegation } = useProxyDelegations();

  const candidates = useMemo(
    () => staff.filter((s) => Boolean(s.member_id) && s.member_id !== appUser?.member_id && s.is_approved !== false),
    [staff, appUser?.member_id]
  );

  const [proxyUid, setProxyUid] = useState('');
  const [startDate, setStartDate] = useState(() => toKstDateString());
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return toKstDateString(d);
  });
  const [reason, setReason] = useState('출장/휴가로 인한 결재 권한 대결 위임');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUid = proxyUid || candidates[0]?.member_id;
    if (!targetUid) return;
    const targetStaff = candidates.find((c) => c.member_id === targetUid);
    setSubmitting(true);
    const ok = await createDelegation({
      proxy_uid: targetUid,
      delegate_id: targetUid,
      start_date: startDate,
      end_date: endDate,
      reason,
      proxy_name: targetStaff?.user_name,
    });
    setSubmitting(false);
    if (ok) {
      setReason('출장/휴가로 인한 결재 권한 대결 위임');
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl shadow-xl w-full max-w-lg p-5 space-y-4 max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between border-b pb-3 border-gray-200 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-bold text-gray-900 dark:text-white">{t("부재자 결재 권한 위임")}</h2>
            </div>
            <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500">
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 bg-neutral-50 dark:bg-neutral-800/50 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800">
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">{t("대리 결재자 선택")}</label>
              <select
                value={proxyUid || (candidates[0]?.member_id ?? '')}
                onChange={(e) => setProxyUid(e.target.value)}
                className="w-full text-xs p-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
              >
                {candidates.map((c) => (
                  <option key={c.uid} value={c.member_id ?? ''}>
                    {c.user_name} ({c.rank || '사원'} · {c.branch || '본사'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">{t("위임 시작일")}</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">{t("위임 종료일")}</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">{t("위임 사유")}</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full text-xs p-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting || candidates.length === 0}
              className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-lg text-xs transition shadow-xs"
            >
              {submitting ? t("등록 중...") : t("위임 등록")}
            </button>
          </form>

          <div className="space-y-2">
            <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200">{t("내 활성 위임 내역")}</h3>
            {loading ? (
              <p className="text-xs text-neutral-400 py-2">{t("불러오는 중...")}</p>
            ) : delegations.length === 0 ? (
              <p className="text-xs text-neutral-400 py-2">{t("현재 설정된 대결 위임 내역이 없습니다.")}</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {delegations.map((del) => {
                  const displayName =
                    del.proxy_name ||
                    staff.find((s) => s.member_id === (del.proxy_uid || del.delegate_id))?.user_name ||
                    t("대리 결재자");
                  return (
                    <div key={del.id} className="p-2.5 bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold text-gray-900 dark:text-white">{displayName}</p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 flex items-center gap-1 mt-0.5">
                          <Calendar className="w-3 h-3" /> {del.start_date} ~ {del.end_date}
                        </p>
                        <p className="text-[11px] text-neutral-400 mt-0.5">{del.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => revokeDelegation(del.id)}
                        className="px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" /> {t("취소")}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
