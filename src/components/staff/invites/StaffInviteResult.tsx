"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { StaffInviteCommitResponse } from '@/hooks/hr/useStaffInvites';
import { downloadInviteResult, InviteResultItem } from '@/lib/hr/staffInvites/inviteExcel';
import { toast } from 'sonner';
import { CheckCircle2, AlertTriangle, Download, Copy, Check } from 'lucide-react';

interface StaffInviteResultProps {
  result: StaffInviteCommitResponse;
  onClose: () => void;
}

export function StaffInviteResult({ result, onClose }: StaffInviteResultProps) {
  const { t } = useLanguage();
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  const expiryDate = result.expires_at ? result.expires_at.slice(0, 10) : '';

  const getFullLink = (relativeLink: string) => {
    if (typeof window === 'undefined') return relativeLink;
    if (relativeLink.startsWith('http://') || relativeLink.startsWith('https://')) {
      return relativeLink;
    }
    const origin = window.location.origin.replace(/\/$/, '');
    const path = relativeLink.startsWith('/') ? relativeLink : `/${relativeLink}`;
    return `${origin}${path}`;
  };

  const handleCopyRow = async (id: string, code: string, link: string) => {
    try {
      const fullLink = getFullLink(link);
      await navigator.clipboard.writeText(`${code}\n${fullLink}`);
      setCopiedId(id);
      toast.success(t("초대 정보가 클립보드에 복사되었습니다."));
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error(t("클립보드 복사에 실패했습니다."));
    }
  };

  const handleCopyAll = async () => {
    try {
      const text = result.items
        .map((it) => `${it.name}\t${it.code}\t${getFullLink(it.link)}`)
        .join('\n');
      await navigator.clipboard.writeText(text);
      toast.success(t("전체 초대 코드가 복사되었습니다."));
    } catch {
      toast.error(t("클립보드 복사에 실패했습니다."));
    }
  };

  const handleDownloadExcel = async () => {
    try {
      const items: InviteResultItem[] = result.items.map((it) => ({
        ...it,
        expires_at: result.expires_at,
      }));
      await downloadInviteResult(items);
    } catch {
      toast.error(t("결과 엑셀 다운로드 중 오류가 발생했습니다."));
    }
  };

  const handleSafeClose = () => {
    if (window.confirm(t("코드는 이 화면을 닫으면 다시 확인할 수 없습니다. 정말 닫으시겠습니까?"))) {
      onClose();
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/50 space-y-1">
        <div className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300 text-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{t("{count}명 초대를 만들었습니다. 30일 안에 가입해야 합니다.").replace('{count}', String(result.created))} ({expiryDate} {t("만료")})</span>
        </div>
        <p className="text-amber-700 dark:text-amber-400 font-semibold flex items-center gap-1">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          {t("초대 코드는 이 화면에서만 확인할 수 있습니다. 창을 닫기 전에 반드시 엑셀을 저장하세요.")}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadExcel}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg shadow-sm flex items-center gap-1 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            {t("결과 엑셀 다운로드")}
          </button>
          <button
            type="button"
            onClick={handleCopyAll}
            className={[
              "px-3 py-1.5 border border-neutral-300 dark:border-neutral-700",
              "hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg font-medium flex items-center gap-1",
            ].join(" ")}
          >
            <Copy className="w-3.5 h-3.5" />
            {t("전체 복사")}
          </button>
        </div>
        <span className="text-neutral-400">
          * {t("메일·문자는 발송되지 않으므로 관리자가 직접 전달해야 합니다.")}
        </span>
      </div>

      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
        <div className="overflow-x-auto"><table className="w-full text-left border-collapse">
          <thead className="bg-neutral-100 dark:bg-neutral-800/60 sticky top-0 text-neutral-600 dark:text-neutral-300">
            <tr>
              <th className="p-2 border-b dark:border-neutral-700">{t("이름")}</th>
              <th className="p-2 border-b dark:border-neutral-700 w-32">{t("초대 코드")}</th>
              <th className="p-2 border-b dark:border-neutral-700">{t("가입 링크")}</th>
              <th className="p-2 border-b dark:border-neutral-700 w-16 text-center">{t("복사")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {result.items.map((it) => {
              const fullLink = getFullLink(it.link);
              const isCopied = copiedId === it.inviteId;
              return (
                <tr key={it.inviteId}>
                  <td className="p-2 font-medium">{it.name}</td>
                  <td className="p-2 font-mono font-bold tracking-wider text-blue-600 dark:text-blue-400">
                    {it.code}
                  </td>
                  <td className="p-2 font-mono text-neutral-500 truncate max-w-xs" title={fullLink}>
                    {fullLink}
                  </td>
                  <td className="p-2 text-center">
                    <button
                      type="button"
                      onClick={() => handleCopyRow(it.inviteId, it.code, it.link)}
                      className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded text-neutral-600 dark:text-neutral-300"
                      title={t("복사")}
                    >
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </div>

      <div className="flex justify-end pt-2 border-t border-neutral-200 dark:border-neutral-800">
        <button
          type="button"
          onClick={handleSafeClose}
          className={[
            "px-4 py-2 border border-neutral-300 dark:border-neutral-700",
            "hover:bg-neutral-100 dark:hover:bg-neutral-800 font-semibold rounded-lg text-neutral-700 dark:text-neutral-300",
          ].join(" ")}
        >
          {t("확인 및 닫기")}
        </button>
      </div>
    </div>
  );
}
