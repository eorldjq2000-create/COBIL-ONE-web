'use client';

import React, { useEffect, useState } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, where, orderBy, getDocs, Timestamp } from 'firebase/firestore';
import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { Download, AlertCircle, FileText, Calendar } from 'lucide-react';

interface AuditLog {
  id: string;
  applicantId: string;
  company_code: string;
  downloadedBy: string;
  downloadedAt: Date;
}

export default function RecruitingLogsContent() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchLogs() {
      if (!appUser?.company_code) return;
      try {
        const q = query(
          collection(db, 'download_logs'),
          where('company_code', '==', appUser.company_code),
          orderBy('downloadedAt', 'desc')
        );
        const snapshot = await getDocs(q);
        const fetchedLogs = snapshot.docs.map(doc => {
          const data = doc.data();
          return {
            id: doc.id,
            ...data,
            downloadedAt: data.downloadedAt ? (data.downloadedAt as Timestamp).toDate() : new Date(),
          } as AuditLog;
        });
        setLogs(fetchedLogs);
      } catch (err) {
        console.error('Failed to fetch audit logs:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchLogs();
  }, [appUser?.company_code]);

  const handleExportExcel = async () => {
    try {
      const ExcelJS = await loadExcelJsEngine("excel-load-audit-logs");
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("AuditLogs");
      const headers = [
        t('로그 ID'),
        t('지원자 식별자(ID)'),
        t('다운로드 담당자(UID)'),
        t('다운로드 일시'),
      ];
      worksheet.addRow(headers);
      const rows = logs.map(log => [
        log.id,
        log.applicantId,
        log.downloadedBy,
        log.downloadedAt.toLocaleString(undefined, { timeZone: 'Asia/Seoul' }),
      ]);
      worksheet.addRows(rows);

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const now = new Date();
      const kstDateStr = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
      a.download = `AuditLogs_${appUser?.company_code}_${kstDateStr}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export audit logs:', err);
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto min-h-screen pb-32">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <FileText className="w-6 h-6 text-blue-600" />
            {t('채용 데이터 다운로드 이력 (감사 로그)')}
          </h1>
          <p className="text-gray-500 mt-1">{t('개인정보 보호법 제29조(안전조치의무)에 따라 다운로드 기록을 보관합니다.')}</p>
        </div>
        <button
          onClick={handleExportExcel}
          disabled={logs.length === 0}
          className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg shadow disabled:opacity-50 transition-colors"
        >
          <Download className="w-4 h-4" />
          {t('엑셀 내보내기')}
        </button>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl shadow border border-gray-200 dark:border-gray-700 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-gray-500">{t('로그를 불러오는 중입니다...')}</div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center text-gray-500 flex flex-col items-center">
            <AlertCircle className="w-8 h-8 mb-2 text-gray-400" />
            <p>{t('다운로드 이력이 없습니다.')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="bg-gray-50 dark:bg-gray-900 text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
                <tr>
                  <th className="px-6 py-4 font-medium">{t('다운로드 일시')}</th>
                  <th className="px-6 py-4 font-medium">{t('담당자 UID')}</th>
                  <th className="px-6 py-4 font-medium">{t('대상 지원자 ID')}</th>
                  <th className="px-6 py-4 font-medium">{t('고유 식별자')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap text-gray-900 dark:text-gray-100 flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-gray-400" />
                      {log.downloadedAt.toLocaleString(undefined, { timeZone: 'Asia/Seoul' })}
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-blue-600 dark:text-blue-400">{log.downloadedBy}</td>
                    <td className="px-6 py-4 text-gray-600 dark:text-gray-300 font-mono text-xs">{log.applicantId}</td>
                    <td className="px-6 py-4 text-gray-400 font-mono text-xs">{log.id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
