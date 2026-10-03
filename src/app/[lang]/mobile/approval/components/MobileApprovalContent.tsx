"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useSearchParams } from 'next/navigation';
import { useMobileApproval } from '@/hooks/approval/useMobileApproval';
import { Search, RotateCw, AlertTriangle, Inbox, X } from 'lucide-react';
import MobileApprovalCard from './MobileApprovalCard';
import MobileApprovalSheet from './MobileApprovalSheet';
import type { ApprovalTab } from '../types';

export default function MobileApprovalContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const searchParams = useSearchParams();
  const initialId = searchParams.get('id');

  const {
    classified,
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    filteredDocs,
    loading,
    error,
    refetch,
    selectedDoc,
    detailLoading,
    openDetail,
    closeDetail,
    processAction,
    processing,
    isTruncated,
  } = useMobileApproval(initialId);

  const tabs: { key: ApprovalTab; label: string; count: number }[] = [
    { key: 'pending', label: t('결재 대기'), count: classified.pending.length },
    { key: 'my', label: t('내 기안'), count: classified.my.length },
    { key: 'completed', label: t('처리 완료'), count: classified.completed.length },
  ];

  const userStamp = ((appUser as unknown) as Record<string, unknown>)?.stamp_url as string | undefined;

  return (
    <div className="min-h-full px-4 pt-4 pb-20 space-y-4 max-w-lg mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-neutral-100 tracking-tight">
            {t('전자결재')}
          </h1>
          <p className="text-[11px] text-neutral-500 font-medium">
            {t('모바일 승인·반려 및 결재선 확인')}
          </p>
        </div>
        <button
          onClick={refetch}
          disabled={loading}
          className={`w-11 h-11 flex items-center justify-center rounded-2xl bg-neutral-900
            border border-neutral-800 text-neutral-400 hover:text-neutral-100
            active:scale-95 transition-all`}
          aria-label={t('새로고침')}
        >
          <RotateCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-500' : ''}`} />
        </button>
      </div>

      {/* Truncated notice */}
      {isTruncated && (
        <div className="p-3 rounded-2xl bg-amber-950/30 border border-amber-800/50 flex items-center gap-2 text-xs text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
          <span>{t('1,000건을 초과하여 일부 문서가 생략되었습니다.')}</span>
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-neutral-900 border border-neutral-800">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`min-h-11 py-2 rounded-xl text-xs font-bold transition-all flex flex-col items-center justify-center gap-0.5 select-none ${
                isActive
                  ? 'bg-neutral-800 text-amber-400 shadow-md border border-neutral-700'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <span>{tab.label}</span>
              <span className="text-[10px] font-mono opacity-80">({tab.count})</span>
            </button>
          );
        })}
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('제목·기안자 검색')}
          className={`w-full min-h-11 pl-10 pr-9 py-2 rounded-2xl bg-neutral-900 border
            border-neutral-800 text-xs text-neutral-100 placeholder:text-neutral-500
            focus:outline-none focus:border-amber-500`}
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery('')}
            className="w-8 h-8 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center text-neutral-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Doc List */}
      <div className="space-y-3">
        {loading && filteredDocs.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="p-4 rounded-2xl bg-neutral-900/60 border border-neutral-800/60 min-h-[88px] animate-pulse space-y-3"
              >
                <div className="h-4 bg-neutral-800 rounded w-2/3" />
                <div className="h-3 bg-neutral-800 rounded w-1/3" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="p-8 text-center space-y-3 rounded-2xl bg-neutral-900/50 border border-neutral-800">
            <p className="text-xs text-rose-400 font-medium">{error}</p>
            <button
              onClick={refetch}
              className="px-4 py-2 rounded-xl bg-neutral-800 text-neutral-200 text-xs font-bold min-h-11"
            >
              {t('다시 시도')}
            </button>
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="p-12 text-center space-y-2 rounded-2xl bg-neutral-900/30 border border-neutral-850">
            <Inbox className="w-8 h-8 text-neutral-600 mx-auto" />
            <p className="text-xs text-neutral-400 font-bold">
              {searchQuery ? t('검색 결과가 없습니다.') : t('처리할 결재가 없습니다.')}
            </p>
          </div>
        ) : (
          filteredDocs.map((doc) => (
            <MobileApprovalCard
              key={doc.id}
              doc={doc}
              currentUserUid={appUser?.uid}
              currentUserRank={appUser?.rank ?? undefined}
              currentUserRole={appUser?.role ?? undefined}
              onClick={() => openDetail(doc.id, doc._originalCollection || doc.collection)}
            />
          ))
        )}
      </div>

      {/* Detail Bottom Sheet */}
      <MobileApprovalSheet
        doc={selectedDoc}
        loading={detailLoading}
        currentUserUid={appUser?.uid}
        currentUserRank={appUser?.rank ?? undefined}
        currentUserRole={appUser?.role ?? undefined}
        userStampUrl={userStamp}
        onClose={closeDetail}
        onAction={processAction}
        processing={processing}
      />
    </div>
  );
}
