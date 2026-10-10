"use client";

import { toast } from 'sonner';
import { formatKstDate, formatCode, buildMailto } from './portalModal.logic';

interface PortalLinkResultProps {
  result: {
    link: string;
    code: string;
    expiresAt: number;
    mailSubject: string;
    mailBody: string;
    email: string;
  };
  t: (key: string) => string;
  onClose: () => void;
}

export function PortalLinkResult({ result, t, onClose }: PortalLinkResultProps) {
  const handleCopyLink = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard
        .writeText(result.link)
        .then(() => {
          toast.success(t('복사했습니다. 링크와 코드는 지금 한 번만 보입니다'));
        })
        .catch(() => {
          toast.error(t('복사하지 못했습니다. 링크를 직접 선택해 복사하세요'));
        });
    }
  };

  const mailtoUrl = buildMailto({
    email: result.email,
    subject: result.mailSubject,
    body: result.mailBody,
    code: result.code,
  });

  return (
    <div className="p-4 bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-xl space-y-4">
      {/* 1. 링크 섹션 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-blue-900 dark:text-blue-300">{t('① 링크')}</span>
          <span className="text-xs text-neutral-500">
            {t('{date} 까지 · 한 번만 쓸 수 있습니다').replace('{date}', formatKstDate(result.expiresAt))}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={result.link}
            className="flex-1 px-3 py-2 text-xs font-mono bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg select-all"
          />
          <button
            type="button"
            onClick={handleCopyLink}
            className="px-3 py-2 text-xs font-bold text-blue-600 bg-white dark:bg-neutral-900 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors min-h-[44px]"
          >
            {t('복사')}
          </button>
        </div>
        <div className="flex items-center gap-2 pt-1">
          {mailtoUrl && (
            <a
              href={mailtoUrl}
              className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors"
            >
              {t('메일 앱으로 보내기')}
            </a>
          )}
          {/* 설계 I3 명시: 모바일 기기 네이티브 공유 API 지원 시에만 버튼 표시 (typeof === 'function' 예외 허용 1곳) */}
          {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
            <button
              type="button"
              onClick={() => {
                navigator.share({
                  title: result.mailSubject,
                  text: result.mailSubject,
                  url: result.link,
                }).catch(() => {});
              }}
              className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors"
            >
              {t('공유')}
            </button>
          )}
        </div>
      </div>

      {/* 2. 확인 코드 섹션 */}
      <div className="p-3 bg-white dark:bg-neutral-900 rounded-lg border border-neutral-200 dark:border-neutral-800 space-y-1">
        <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t('② 확인 코드')}</span>
        <div className="py-2 text-center">
          <span className="text-2xl font-black tracking-widest font-mono text-neutral-900 dark:text-white">
            {formatCode(result.code)}
          </span>
        </div>
        <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
          {t('코드는 링크와 다른 방법(전화·문자)으로 알려 주세요. 링크와 같은 메시지에 넣으면 보호가 되지 않습니다.')}
        </p>
      </div>

      {/* 경고 및 닫기 */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1 border-t border-blue-100 dark:border-blue-900/40">
        <p className="text-xs text-red-600 dark:text-red-400 font-bold">
          {t('링크와 코드는 지금만 보입니다. 닫으면 다시 볼 수 없어요.')}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="w-full sm:w-auto px-4 py-2 text-xs font-bold text-white bg-neutral-800 hover:bg-neutral-900 dark:bg-neutral-700 dark:hover:bg-neutral-600 rounded-lg transition-colors min-h-[44px]"
        >
          {t('닫기')}
        </button>
      </div>
    </div>
  );
}
