import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { getAccessToken } from '@/lib/v2/auth';
import { toast } from 'sonner';

export default function DataExportCard() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [selectedEntity, setSelectedEntity] = useState<string>('items');
  const [selectedFormat, setSelectedFormat] = useState<string>('csv');
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const handleDownload = async () => {
    if (isExporting) return;
    setIsExporting(true);

    try {
      const token = await getAccessToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      if (appUser?.company_code) {
        headers['x-company-id'] = appUser.company_code;
      }

      const res = await fetch(
        `/api/v2/exports?entity=${encodeURIComponent(selectedEntity)}&format=${encodeURIComponent(selectedFormat)}`,
        {
          method: 'GET',
          headers,
        }
      );
      if (res.status === 403) {
        toast.error(t('이 데이터를 내보낼 권한이 없습니다.'));
        return;
      }
      if (res.status === 429) {
        toast.error(t('요청 한도를 초과했습니다. 잠시 후 다시 시도해주세요.'));
        return;
      }
      if (!res.ok) {
        toast.error(t('데이터 내보내기에 실패했습니다.'));
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition');
      let filename = `${selectedEntity}.${selectedFormat}`;
      if (disposition && disposition.includes('filename=')) {
        const match = disposition.match(/filename="?([^";]+)"?/);
        if (match && match[1]) {
          filename = match[1];
        }
      }

      if (
        typeof window !== 'undefined' &&
        window.URL &&
        typeof window.URL.createObjectURL === 'function'
      ) {
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(downloadUrl);
      }

      toast.success(t('데이터 내보내기가 완료되었습니다.'));
    } catch {
      toast.error(t('데이터 내보내기에 실패했습니다.'));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {t('데이터 내보내기')}
        </h3>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
          {t('업무 데이터를 CSV 또는 엑셀 파일로 다운로드합니다.')}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
            {t('내보내기 대상')}
          </label>
          <select
            value={selectedEntity}
            onChange={(e) => setSelectedEntity(e.target.value)}
            className="w-full text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 min-h-[40px]"
          >
            <option value="items">{t('품목')}</option>
            <option value="clients">{t('거래처')}</option>
            <option value="sales-orders">{t('수주')}</option>
            <option value="purchase-orders">{t('발주')}</option>
            <option value="journal-entries">{t('일반전표')}</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
            {t('파일 형식')}
          </label>
          <select
            value={selectedFormat}
            onChange={(e) => setSelectedFormat(e.target.value)}
            className="w-full text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 min-h-[40px]"
          >
            <option value="csv">CSV</option>
            <option value="xlsx">{t('엑셀')}</option>
          </select>
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={handleDownload}
          disabled={isExporting}
          className={[
            'px-4 py-2 min-h-[40px] text-xs font-medium rounded-lg transition shrink-0 inline-flex items-center gap-2',
            'bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 disabled:cursor-not-allowed',
          ].join(' ')}
        >
          {isExporting ? t('내보내는 중...') : t('내보내기')}
        </button>
      </div>
    </div>
  );
}
