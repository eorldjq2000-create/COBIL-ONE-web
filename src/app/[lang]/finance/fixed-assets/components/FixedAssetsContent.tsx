'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/utils/permissions';
import { useFixedAssets } from './useFixedAssets';
import { summarize, filterAssets, canDispose, type FixedAssetItem } from './fixedAssetRegister.logic';
import FixedAssetFormModal from './FixedAssetFormModal';
import DepreciationRunPanel from './DepreciationRunPanel';
import DisposeModal from './DisposeModal';

export default function FixedAssetsContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const canWrite = hasPermission(appUser, 'canWriteFinance');
  const fmt = (n: number) => new Intl.NumberFormat('ko-KR').format(n);

  const { assets, loading, submitting, error, createAsset, disposeAsset, runDepreciation } = useFixedAssets();
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isRunOpen, setIsRunOpen] = useState(false);
  const [disposingAsset, setDisposingAsset] = useState<FixedAssetItem | null>(null);

  const summary = summarize(assets);
  const filtered = filterAssets(assets, { q, status: statusFilter });

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{t('고정자산 대장')}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('고정자산 마스터 및 감가상각 전표를 관리합니다.')}</p>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setIsRunOpen(true)}
              className="rounded bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700">
              {t('월 상각 실행')}
            </button>
            <button type="button" onClick={() => setIsFormOpen(true)}
              className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
              {t('자산 등록')}
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-lg border bg-white p-4 shadow-sm dark:bg-gray-800">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t('총 취득원가')}</p>
          <p className="mt-1 text-lg font-bold text-gray-900 dark:text-white">{fmt(summary.totalCost)} {t('원')}</p>
        </div>
        <div className="rounded-lg border bg-white p-4 shadow-sm dark:bg-gray-800">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t('감가상각누계액')}</p>
          <p className="mt-1 text-lg font-bold text-amber-600">{fmt(summary.totalAccumulated)} {t('원')}</p>
        </div>
        <div className="rounded-lg border bg-white p-4 shadow-sm dark:bg-gray-800">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t('장부가액')}</p>
          <p className="mt-1 text-lg font-bold text-blue-600">{fmt(summary.totalBookValue)} {t('원')}</p>
        </div>
        <div className="rounded-lg border bg-white p-4 shadow-sm dark:bg-gray-800">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t('관리 자산 수')}</p>
          <p className="mt-1 text-lg font-bold text-gray-900 dark:text-white">{summary.activeCount} / {summary.totalCount} {t('건')}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <input type="text" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder={t('자산명, 자산번호, 카테고리 검색...')}
          className="w-full max-w-xs rounded border px-3 py-1.5 text-sm" />
        <div className="flex items-center gap-1">
          {['ALL', 'ACTIVE', 'FULLY_DEPRECIATED', 'DISPOSED'].map((st) => (
            <button key={st} type="button" onClick={() => setStatusFilter(st)}
              className={`rounded px-2.5 py-1 text-xs font-medium ${statusFilter === st ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300'}`}>
              {st === 'ALL' ? t('전체') : st === 'ACTIVE' ? t('상각중') : st === 'FULLY_DEPRECIATED' ? t('상각완료') : t('처분완료')}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="rounded bg-red-50 p-3 text-sm text-red-600">{error}</div>}

      <div className="overflow-x-auto rounded-lg border bg-white shadow-sm dark:bg-gray-800">
        <table className="w-full text-left text-sm text-gray-500 dark:text-gray-400">
          <thead className="bg-gray-50 text-xs uppercase text-gray-700 dark:bg-gray-700 dark:text-gray-300">
            <tr>
              <th className="px-4 py-3">{t('자산번호')}</th>
              <th className="px-4 py-3">{t('자산명')}</th>
              <th className="px-4 py-3">{t('카테고리')}</th>
              <th className="px-4 py-3">{t('취득일자')}</th>
              <th className="px-4 py-3 text-right">{t('취득원가')}</th>
              <th className="px-4 py-3 text-right">{t('상각누계액')}</th>
              <th className="px-4 py-3 text-right">{t('장부가액')}</th>
              <th className="px-4 py-3 text-center">{t('상각방법')}</th>
              <th className="px-4 py-3 text-center">{t('최종상각월')}</th>
              <th className="px-4 py-3 text-center">{t('상태')}</th>
              {canWrite && <th className="px-4 py-3 text-center">{t('관리')}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {loading ? (
              <tr><td colSpan={canWrite ? 11 : 10} className="py-8 text-center">{t('로딩 중...')}</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={canWrite ? 11 : 10} className="py-8 text-center">{t('등록된 고정자산이 없습니다.')}</td></tr>
            ) : (
              filtered.map((item) => (
                <tr key={item.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/50">
                  <td className="px-4 py-3 font-mono text-xs">{item.asset_no || '-'}</td>
                  <td className="px-4 py-3 font-medium text-gray-900 dark:text-white">{item.name}</td>
                  <td className="px-4 py-3">{item.category || '-'}</td>
                  <td className="px-4 py-3 text-xs">{item.acquired_at}</td>
                  <td className="px-4 py-3 text-right">{fmt(item.cost || 0)} {t('원')}</td>
                  <td className="px-4 py-3 text-right text-amber-600">{fmt(item.accumulated_depreciation || 0)} {t('원')}</td>
                  <td className="px-4 py-3 text-right font-medium text-blue-600">{fmt(item.book_value || 0)} {t('원')}</td>
                  <td className="px-4 py-3 text-center text-xs">{item.method === 'STRAIGHT_LINE' ? t('정액법') : t('정률법')}</td>
                  <td className="px-4 py-3 text-center text-xs">{item.last_dep_month || '-'}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${item.status === 'ACTIVE' ? 'bg-green-100 text-green-800' : item.status === 'FULLY_DEPRECIATED' ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'}`}>
                      {item.status === 'ACTIVE' ? t('상각중') : item.status === 'FULLY_DEPRECIATED' ? t('상각완료') : t('처분완료')}
                    </span>
                  </td>
                  {canWrite && (
                    <td className="px-4 py-3 text-center">
                      {canDispose(item) && (
                        <button type="button" onClick={() => setDisposingAsset(item)}
                          className="rounded border border-rose-300 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50">
                          {t('처분')}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <FixedAssetFormModal isOpen={isFormOpen} onClose={() => setIsFormOpen(false)} onSubmit={createAsset} submitting={submitting} />
      <DepreciationRunPanel isOpen={isRunOpen} onClose={() => setIsRunOpen(false)} assets={assets} onRun={runDepreciation} submitting={submitting} />
      <DisposeModal isOpen={!!disposingAsset} onClose={() => setDisposingAsset(null)} asset={disposingAsset} onDispose={disposeAsset} submitting={submitting} />
    </div>
  );
}
