"use client";

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '@/contexts/LanguageContext';
import { useStaffInvites, StaffInviteListItem, StaffInviteReissueResponse } from '@/hooks/hr/useStaffInvites';
import { toast } from 'sonner';
import { RefreshCw, Copy, Check, X, AlertTriangle, FileSpreadsheet } from 'lucide-react';

interface StaffInviteListProps { isMasterOrAdmin: boolean; onOpenImportModal?: () => void; }

type FilterType = 'ALL' | 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'CANCELED';
const BADGE: Record<string, string> = {
  ACCEPTED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
  EXPIRED: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  CANCELED: 'bg-neutral-100 text-neutral-400 line-through dark:bg-neutral-800',
};
const ICONS: Record<string, string> = { PENDING: '◷ ', ACCEPTED: '✓ ', EXPIRED: '⏹ ', CANCELED: '✕ ' };
const FILTERS: FilterType[] = ['ALL', 'PENDING', 'ACCEPTED', 'EXPIRED', 'CANCELED'];

export function StaffInviteList({ isMasterOrAdmin, onOpenImportModal }: StaffInviteListProps) {
  const { t } = useLanguage();
  const [items, setItems] = useState<StaffInviteListItem[]>([]);
  const [filter, setFilter] = useState<FilterType>('ALL');
  const [reissueTarget, setReissueTarget] = useState<(StaffInviteReissueResponse & { name: string }) | null>(null);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const { list, reissue, cancel, loading } = useStaffInvites();

  const loadList = useCallback(() => { list().then(setItems).catch(() => {}); }, [list]);
  useEffect(() => { loadList(); }, [loadList]);

  const counts = useMemo(() => items.reduce((acc, it) => {
    if (acc[it.status] !== undefined) acc[it.status]++;
    return acc;
  }, { ALL: items.length, PENDING: 0, ACCEPTED: 0, EXPIRED: 0, CANCELED: 0 } as Record<string, number>), [items]);

  const filtered = useMemo(() => (filter === 'ALL' ? items : items.filter((it) => it.status === filter)), [items, filter]);

  const handleReissue = async (it: StaffInviteListItem) => {
    if (!window.confirm(`${it.name}${t("님의 초대 코드를 재발급하시겠습니까? 이전 코드는 즉시 무효화됩니다.")}`)) return;
    try { setReissueTarget({ ...(await reissue(it.inviteId)), name: it.name }); loadList(); } catch { toast.error(t("재발급 처리에 실패했습니다.")); }
  };

  const handleCancel = async (it: StaffInviteListItem) => {
    if (!window.confirm(`${it.name}${t("님의 초대를 취소하시겠습니까? 예약된 정원이 반환됩니다.")}`)) return;
    try { await cancel(it.inviteId); toast.success(t("초대가 취소되었습니다.")); loadList(); } catch { toast.error(t("초대 취소 처리에 실패했습니다.")); }
  };

  const copyToClipboard = async (text: string, type: 'code' | 'link') => {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const full = type === 'link' && !text.startsWith('http') ? `${origin}${text.startsWith('/') ? '' : '/'}${text}` : text;
      await navigator.clipboard.writeText(full);
      setCopiedType(type);
      toast.success(t("클립보드에 복사되었습니다."));
      setTimeout(() => setCopiedType(null), 2000);
    } catch { toast.error(t("복사에 실패했습니다.")); }
  };

  const filterLabels: Record<FilterType, string> = { ALL: t("전체"), PENDING: t("대기"), ACCEPTED: t("가입 완료"), EXPIRED: t("만료"), CANCELED: t("취소") };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-1.5 border-b dark:border-neutral-800 pb-2">
        {FILTERS.map((ft) => (
          <button
            key={ft}
            type="button"
            onClick={() => setFilter(ft)}
            className={`px-2.5 py-1 rounded-lg font-bold transition-colors ${
              filter === ft
                ? 'bg-neutral-800 dark:bg-neutral-100 text-white dark:text-neutral-900 shadow-sm'
                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200'
            }`}
          >
            {filterLabels[ft]} {counts[ft]}
          </button>
        ))}
      </div>

      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
        <div className="overflow-x-auto"><table className="w-full text-left border-collapse">
          <thead className="bg-neutral-50 dark:bg-neutral-950/60 sticky top-0 text-neutral-500">
            <tr>
              <th className="p-2 border-b dark:border-neutral-800">{t("이름")}</th>
              <th className="p-2 border-b dark:border-neutral-800">{t("직급")}</th>
              <th className="p-2 border-b dark:border-neutral-800">{t("부서")}</th>
              <th className="p-2 border-b dark:border-neutral-800">{t("사번")}</th>
              <th className="p-2 border-b dark:border-neutral-800">{t("상태")}</th>
              <th className="p-2 border-b dark:border-neutral-800">{t("만료/가입일")}</th>
              <th className="p-2 border-b dark:border-neutral-800 text-center">{t("작업")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-neutral-400">
                  <p className="mb-2">{loading ? t("초대 목록을 불러오는 중...") : t("아직 초대가 없습니다.")}</p>
                  {isMasterOrAdmin && onOpenImportModal && (
                    <button
                      type="button"
                      onClick={onOpenImportModal}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold inline-flex items-center gap-1"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" /> {t("엑셀로 직원 등록")}
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const dateLabel = item.status === 'ACCEPTED' ? `${item.accepted_at?.slice(0, 10) || '-'} ${t("가입")}`
                  : item.status === 'PENDING' || item.status === 'EXPIRED' ? `${item.expires_at?.slice(0, 10) || '-'} ${t("만료")}` : '—';
                const badgeClass = BADGE[item.status] || 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300';
                const statusText = `${ICONS[item.status] || ''}${filterLabels[item.status as FilterType] || item.status}`;
                return (
                  <tr key={item.inviteId} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                    <td className="p-2 font-medium">{item.name}</td>
                    <td className="p-2">{item.rank}</td>
                    <td className="p-2 text-neutral-500">{item.department || '-'}</td>
                    <td className="p-2 text-neutral-500">{item.employee_id || '-'}</td>
                    <td className="p-2"><span className={`px-1.5 py-0.5 rounded font-semibold ${badgeClass}`}>{statusText}</span></td>
                    <td className="p-2 text-neutral-500">{dateLabel}</td>
                    <td className="p-2 text-center">
                      {isMasterOrAdmin && (item.status === 'PENDING' || item.status === 'EXPIRED') ? (
                        <div className="flex items-center justify-center gap-1">
                          <button type="button" onClick={() => handleReissue(item)} className="px-2 py-0.5 border rounded hover:bg-neutral-100 font-medium">
                            {t("재발급")}
                          </button>
                          {item.status === 'PENDING' && (
                            <button
                              type="button"
                              onClick={() => handleCancel(item)}
                              className="px-2 py-0.5 border border-rose-200 rounded hover:bg-rose-50 text-rose-600 font-medium"
                            >
                              {t("취소")}
                            </button>
                          )}
                        </div>
                      ) : <span className="text-neutral-300 dark:text-neutral-600">—</span>}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table></div>
      </div>

      {reissueTarget && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-sm p-4 space-y-3">
            <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-2">
              <h3 className="font-bold text-sm text-neutral-800 dark:text-neutral-100 flex items-center gap-1.5">
                <RefreshCw className="w-4 h-4 text-blue-600" /> {t("새 초대 코드 발급 완료")}
              </h3>
              <button type="button" onClick={() => setReissueTarget(null)} className="text-neutral-400 hover:text-neutral-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-neutral-600 dark:text-neutral-300">
              <b>{reissueTarget.name}</b> · {reissueTarget.expires_at.slice(0, 10)} {t("만료")} ({t("30일 연장")})
            </p>
            <div className="bg-neutral-50 dark:bg-neutral-950 p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-neutral-400">{t("코드")}</span>
                <div className="flex items-center gap-1">
                  <span className="font-mono font-bold text-blue-600 text-sm">{reissueTarget.code}</span>
                  <button type="button" onClick={() => copyToClipboard(reissueTarget.code, 'code')} className="p-1 hover:bg-neutral-200 rounded">
                    {copiedType === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-neutral-400">{t("가입 링크")}</span>
                <button
                  type="button"
                  onClick={() => copyToClipboard(reissueTarget.link, 'link')}
                  className="px-2 py-0.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold flex items-center gap-1"
                >
                  {copiedType === 'link' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} {t("링크 복사")}
                </button>
              </div>
            </div>
            <div className="text-[11px] text-amber-600 dark:text-amber-400 space-y-0.5">
              <p className="flex items-center gap-1"><AlertTriangle className="w-3 h-3 shrink-0" /> {t("이전 코드는 즉시 무효화됩니다.")}</p>
              <p className="flex items-center gap-1"><AlertTriangle className="w-3 h-3 shrink-0" /> {t("이 창을 닫으면 코드를 다시 확인할 수 없습니다.")}</p>
            </div>
            <div className="flex justify-end pt-1">
              <button type="button" onClick={() => setReissueTarget(null)} className="px-3 py-1.5 border rounded-lg font-semibold">{t("닫기")}</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
