"use client";
import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { v2Fetch } from '@/lib/v2/client';

interface BranchOption { id: string; name: string; }
interface AuditLog {
  id: string;
  actor_id?: string;
  user_name?: string;
  user_rank?: string;
  branch_code?: string;
  branch_id?: string;
  resource_type?: string;
  module?: string;
  action: string;
  resource_id?: string;
  document_id?: string;
  occurred_at?: string;
  created_at?: string;
}

export default function AuditLogsContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [branchFilter, setBranchFilter] = useState('ALL');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [searchKeyword, setSearchKeyword] = useState('');

  const companyCode = appUser?.company_code;

  useEffect(() => {
    let active = true;
    v2Fetch<BranchOption[] | { rows: BranchOption[] }>('/api/v2/r/branches')
      .then((res) => {
        if (active) setBranches(Array.isArray(res) ? res : res?.rows || []);
      })
      .catch(() => { toast.error(t('지점 목록을 불러오지 못했습니다.')); });
    return () => { active = false; };
  }, [t]);

  const fetchLogs = async (reset = false) => {
    if (!companyCode) return;
    const currentOffset = reset ? 0 : offset;
    if (reset) {
      setLoading(true);
      setLogs([]);
      setOffset(0);
      setHasMore(true);
    }

    try {
      const params = new URLSearchParams();
      params.set('limit', '50');
      params.set('offset', String(currentOffset));
      if (branchFilter !== 'ALL') params.set('branch_id', branchFilter);
      if (moduleFilter !== 'ALL') params.set('resource_type', moduleFilter);
      if (actionFilter !== 'ALL') params.set('action', actionFilter);
      if (searchKeyword.trim() !== '') params.set('q', searchKeyword.trim());

      const res = await v2Fetch<{ events: AuditLog[] }>(`/api/v2/operations/audit?${params.toString()}`);
      const data = res?.events || [];

      if (reset) setLogs(data);
      else setLogs((prev) => [...prev, ...data]);

      setOffset(currentOffset + data.length);
      setHasMore(data.length === 50);
    } catch {
      toast.error(t('로그를 불러오는데 실패했습니다.'));
    } finally {
      setLoading(false);
      setIsLoadingMore(false);
    }
  };

  useEffect(() => {
    fetchLogs(true);
  }, [branchFilter, moduleFilter, actionFilter, searchKeyword, companyCode]);

  const handleLoadMore = () => {
    if (!hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    fetchLogs(false);
  };

  const formatTime = (ts?: string) => {
    if (!ts) return '';
    const d = new Date(ts);
    return isNaN(d.getTime()) ? String(ts) : d.toLocaleString('ko-KR');
  };

  if (loading && logs.length === 0) return <div className="p-4">{t('로딩 중...')}</div>;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('전체 감사 로그 (CCTV)')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4 mb-6 flex-wrap">
            <select className="border p-2 rounded" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
              <option value="ALL">{t('전체 지점')}</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <select className="border p-2 rounded" value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)}>
              <option value="ALL">{t('전체 모듈')}</option>
              <option value="SalesOrders">{t('영업수주')}</option>
              <option value="JournalEntries">{t('회계전표')}</option>
            </select>
            <select className="border p-2 rounded" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
              <option value="ALL">{t('전체 액션')}</option>
              <option value="CREATE">{t('생성 (CREATE)')}</option>
              <option value="UPDATE">{t('수정 (UPDATE)')}</option>
              <option value="DELETE">{t('삭제 (DELETE)')}</option>
            </select>
            <input
              type="text"
              placeholder={t('작업 유형·모듈·내용 검색')}
              className="border p-2 rounded flex-1 min-w-[200px]"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left text-gray-500 dark:text-neutral-400">
              <thead className="text-xs text-gray-700 dark:text-neutral-300 uppercase bg-gray-50">
                <tr>
                  <th className="px-4 py-3">{t('작업 일시')}</th>
                  <th className="px-4 py-3">{t('작업자')}</th>
                  <th className="px-4 py-3">{t('지점명')}</th>
                  <th className="px-4 py-3">{t('모듈')}</th>
                  <th className="px-4 py-3">{t('액션')}</th>
                  <th className="px-4 py-3">{t('대상 문서 ID')}</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const actor = log.user_name ? `${log.user_name} (${log.user_rank || '-'})` : log.actor_id || '-';
                  const branchName = branches.find((b) => b.id === log.branch_id)?.name || '-';
                  const badgeClass = log.action === 'DELETE' ? 'bg-red-100 text-red-800' :
                    log.action === 'CREATE' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800 dark:text-neutral-200';
                  return (
                    <tr key={log.id} className="bg-white dark:bg-neutral-950 border-b hover:bg-gray-50">
                      <td className="px-4 py-3">{formatTime(log.occurred_at || log.created_at)}</td>
                      <td className="px-4 py-3 font-medium text-gray-900 dark:text-neutral-100">{actor}</td>
                      <td className="px-4 py-3">{branchName}</td>
                      <td className="px-4 py-3">{log.resource_type || log.module || '-'}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${badgeClass}`}>
                          {log.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{log.resource_id || log.document_id || '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {hasMore && (
            <div className="mt-4 text-center">
              <button
                onClick={handleLoadMore}
                disabled={isLoadingMore}
                className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 disabled:opacity-50"
              >
                {isLoadingMore ? t('로딩중...') : t('더보기 (Load More)')}
              </button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
