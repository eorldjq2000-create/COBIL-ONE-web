"use client";

import { useState, useEffect, useCallback } from 'react';
import { useApiClient } from '@/lib/apiClient';
import { buildLogsRequest, parseErrorCode } from './portalRequests';
import {
  formatKstMdHm,
  logAtToMs,
  nameByUid,
  logActionLabel,
  logFlagLabels,
  portalErrorText,
} from './portalModal.logic';

interface AccessLogItem {
  id: string;
  portal_uid: string;
  client_id: string;
  action: string;
  ip: string;
  ua?: string;
  at: unknown;
  flags?: string[];
  country?: string;
}

interface PortalAccessLogViewProps {
  clientId: string;
  users: Array<{ uid: string; name: string }>;
  t: (key: string) => string;
  onBack: () => void;
}

export function PortalAccessLogView({
  clientId,
  users,
  t,
  onBack,
}: PortalAccessLogViewProps) {
  const apiFetch = useApiClient();
  const [logs, setLogs] = useState<AccessLogItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errCode, setErrCode] = useState<string | null>(null);

  const fetchLogs = useCallback(
    async (cursor?: string) => {
      const isMore = Boolean(cursor);
      if (isMore) setLoadingMore(true);
      else {
        setLoading(true);
        setErrCode(null);
      }

      try {
        const req = buildLogsRequest(clientId, cursor);
        const res = await apiFetch(req.url, req.init);
        const json = await res.json().catch(() => null);

        if (res.ok && json && Array.isArray(json.logs)) {
          const newLogs: AccessLogItem[] = json.logs;
          setLogs((prev) => {
            if (!isMore) return newLogs;
            const seen = new Set(prev.map((l) => l.id));
            const filtered = newLogs.filter((l) => !seen.has(l.id));
            return [...prev, ...filtered];
          });
          setNextCursor(typeof json.next_cursor === 'string' ? json.next_cursor : null);
        } else {
          setErrCode(parseErrorCode(json) || null);
        }
      } catch {
        setErrCode(null);
      } finally {
        if (isMore) setLoadingMore(false);
        else setLoading(false);
      }
    },
    [clientId, apiFetch]
  );

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-neutral-200 dark:border-neutral-800">
        <button
          type="button"
          onClick={onBack}
          className="px-2.5 py-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors min-h-[44px]"
        >
          {t('‹ 담당자 목록')}
        </button>
        <span className="text-xs font-bold text-neutral-500">{t('접속 기록 보기')}</span>
      </div>

      {loading ? (
        <div className="space-y-2 py-4">
          <div className="h-10 bg-neutral-100 dark:bg-neutral-800 rounded-lg animate-pulse" />
          <div className="h-10 bg-neutral-100 dark:bg-neutral-800 rounded-lg animate-pulse" />
          <div className="h-10 bg-neutral-100 dark:bg-neutral-800 rounded-lg animate-pulse" />
        </div>
      ) : errCode !== null ? (
        <div className="p-6 text-center space-y-3">
          <p className="text-xs text-red-500">{portalErrorText(errCode, t)}</p>
          <button
            type="button"
            onClick={() => void fetchLogs()}
            className="px-3 py-1.5 text-xs font-bold text-blue-600 bg-blue-50 dark:bg-blue-900/30 rounded-lg min-h-[44px]"
          >
            {t('다시 시도')}
          </button>
        </div>
      ) : logs.length === 0 ? (
        <div className="p-8 text-center text-xs text-neutral-400">
          {t('기록이 없습니다')}
        </div>
      ) : (
        <div className="space-y-2">
          {logs.map((log) => {
            const atMs = logAtToMs(log.at);
            const timeStr = atMs !== null ? formatKstMdHm(atMs) : '-';
            const userName = nameByUid(users, log.portal_uid, t);
            const actionText = logActionLabel(log.action, t);
            const flagTexts = logFlagLabels(log.flags, t).join(', ');
            const countryText = log.country && log.country !== 'KR' ? `(${log.country})` : '';

            return (
              <div
                key={log.id}
                className="p-2.5 text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-neutral-400">{timeStr}</span>
                  <span className="font-bold text-neutral-800 dark:text-neutral-200">{userName}</span>
                  <span className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 font-medium text-neutral-600 dark:text-neutral-400">
                    {actionText}
                  </span>
                  {flagTexts ? <span className="text-amber-600 dark:text-amber-400">{flagTexts}</span> : null}
                </div>
                <div className="text-neutral-400 font-mono text-right">
                  {log.ip || '-'} {countryText}
                </div>
              </div>
            );
          })}

          {nextCursor && (
            <div className="pt-2 text-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void fetchLogs(nextCursor)}
                className="px-4 py-2 text-xs font-bold text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors min-h-[44px]"
              >
                {loadingMore ? t('불러오는 중…') : t('더 보기')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
