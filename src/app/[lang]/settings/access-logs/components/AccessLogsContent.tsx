'use client';
import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { formatKstDateTime, toKstDateString, kstDateStringAfterDays } from '@/lib/kst';
import { v2Fetch } from '@/lib/v2/client';
import { AccessLogReviewPanel } from './AccessLogReviewPanel';

export default function AccessLogsContent() {
  const { t } = useLanguage();
  const [from, setFrom] = useState(kstDateStringAfterDays(-7));
  const [to, setTo] = useState(toKstDateString());
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const json = await v2Fetch<any>(`/api/v2/operations/access-logs?from=${from}&to=${to}`);
      setData(json);
    } catch {
      toast.error(t('데이터를 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  };

  const maskIp = (ip: string) => {
    if (!ip) return '*';
    if (ip.includes(':')) return ip; // IPv6 bypass
    return ip.replace(/\.\d+(?=[^.]*$)/, '.*');
  };

  const anomalies = Array.isArray(data?.anomalies) ? data.anomalies : [];
  const days = Array.isArray(data?.days) ? data.days : [];
  const accessLogs = Array.isArray(data?.access_logs) ? data.access_logs : [];

  return (
    <div className="space-y-6">
      <div className="flex gap-4 items-end">
        <div>
          <label className="block text-xs mb-1 text-neutral-500">{t('시작일')}</label>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="p-2 border rounded-xl text-sm dark:bg-neutral-900 dark:border-neutral-700"
          />
        </div>
        <div>
          <label className="block text-xs mb-1 text-neutral-500">{t('종료일')}</label>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="p-2 border rounded-xl text-sm dark:bg-neutral-900 dark:border-neutral-700"
          />
        </div>
        <button
          onClick={fetchLogs}
          disabled={loading}
          className="px-4 py-2 bg-neutral-900 dark:bg-neutral-100 dark:text-neutral-900 text-white rounded-xl text-sm font-bold h-[38px] transition"
        >
          {loading ? t('조회 중...') : t('조회')}
        </button>
      </div>

      {data && (
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-6">
          <div className="flex justify-between items-start mb-6">
            <div>
              <h3 className="font-bold text-lg">{t('점검 결과')}</h3>
              <p className="text-xs text-neutral-500 mt-1">{from} ~ {to}</p>
            </div>
            <div className="flex gap-2">
              {anomalies.length > 0 ? (
                <span className="px-3 py-1 bg-red-100 text-red-700 text-xs font-bold rounded-full">
                  {t('이상징후 발견')} ({anomalies.length})
                </span>
              ) : (
                <span className="px-3 py-1 bg-green-100 text-green-700 text-xs font-bold rounded-full">
                  {t('이상징후 없음')}
                </span>
              )}
            </div>
          </div>

          {days.length > 0 && (
            <div className="mb-6 overflow-x-auto">
              <h4 className="font-bold text-sm mb-2">{t('일자별 봉인 상태')}</h4>
              <div className="flex gap-2">
                {days.map((d: any) => (
                  <div
                    key={d.date}
                    className={`p-2 rounded-lg border text-xs text-center min-w-[80px] ${
                      d.status === 'OK'
                        ? 'border-green-200 bg-green-50 text-green-800'
                        : d.status === 'UNSEALED'
                        ? 'border-neutral-200 bg-neutral-50 text-neutral-800'
                        : 'border-red-200 bg-red-50 text-red-800'
                    }`}
                  >
                    <div className="font-bold">{d.date.slice(5)}</div>
                    <div className="mt-1">{d.status}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="overflow-x-auto max-h-[500px] border rounded-xl">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="sticky top-0 bg-neutral-50 dark:bg-neutral-800 shadow-sm z-10">
                <tr>
                  <th className="p-3 border-b">{t('일시')}</th>
                  <th className="p-3 border-b">{t('사용자')}</th>
                  <th className="p-3 border-b">{t('화면/경로')}</th>
                  <th className="p-3 border-b">{t('정보주체 수')}</th>
                  <th className="p-3 border-b">{t('접속지')}</th>
                </tr>
              </thead>
              <tbody>
                {days.flatMap((day: any) =>
                  (day.docs || []).flatMap((doc: any) => {
                    const uid = doc.data?.uid || doc.id?.slice(11)?.split('_')[0] || '-';
                    const events = Array.isArray(doc.data?.events) ? doc.data.events : [];
                    return events.map((ev: any, i: number) => (
                      <tr key={`${doc.id}-${i}`} className="border-b last:border-0 hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                        <td className="p-3 whitespace-nowrap">{formatKstDateTime(ev.t)}</td>
                        <td className="p-3">{uid}</td>
                        <td className="p-3">{ev.p}</td>
                        <td className="p-3">{Array.isArray(ev.s) ? ev.s.length : ev.n || 0}</td>
                        <td className="p-3 font-mono text-xs">{maskIp(ev.ip)}</td>
                      </tr>
                    ));
                  })
                )}
                {accessLogs.map((log: any) => (
                  <tr key={log.id} className="border-b last:border-0 hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                    <td className="p-3 whitespace-nowrap">{formatKstDateTime(log.occurred_at)}</td>
                    <td className="p-3">{log.actor_id}</td>
                    <td className="p-3">{log.resource_type} ({log.access_type})</td>
                    <td className="p-3">{log.resource_id || '-'}</td>
                    <td className="p-3 font-mono text-xs">{maskIp(log.session_id)}</td>
                  </tr>
                ))}
                {days.length === 0 && accessLogs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-neutral-500">{t('기록이 없습니다.')}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <AccessLogReviewPanel period={{ from, to }} anomalies={anomalies} onReviewed={() => fetchLogs()} />
        </div>
      )}
    </div>
  );
}
