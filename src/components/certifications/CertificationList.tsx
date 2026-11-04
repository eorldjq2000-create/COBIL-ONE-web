"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Plus, Search, Edit, Trash2 } from 'lucide-react';
import { CertificationStatusBadge, UrgencyBadge } from './CertificationStatusBadge';
import { CertificationStatsCards } from './CertificationStatsCards';
import { formatWireframeHeader } from '@/lib/qms/certifications/urgency';
import type { CertificationWithUrgency } from './types';

interface CertificationListProps {
  certifications: CertificationWithUrgency[];
  loading: boolean;
  filterStatus: string;
  onFilterChange: (status: string) => void;
  search: string;
  onSearchChange: (search: string) => void;
  onOpenCreate: () => void;
  onSelectDetail: (cert: CertificationWithUrgency) => void;
  onSelectEdit: (cert: CertificationWithUrgency) => void;
  onDelete: (cert: CertificationWithUrgency) => void;
}

export function CertificationList({
  certifications,
  loading,
  filterStatus,
  onFilterChange,
  search,
  onSearchChange,
  onOpenCreate,
  onSelectDetail,
  onSelectEdit,
  onDelete,
}: CertificationListProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-4">
      <CertificationStatsCards certifications={certifications} />

      {/* 필터 및 검색 바 */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg text-xs">
          {['ALL', 'ACTIVE', 'AUDIT_PENDING', 'EXPIRED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => onFilterChange(st)}
              className={`px-3 py-1 rounded font-medium transition ${
                filterStatus === st
                  ? 'bg-white dark:bg-neutral-700 shadow font-bold text-indigo-600 dark:text-indigo-300'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900'
              }`}
            >
              {st === 'ALL'
                ? t('전체')
                : st === 'ACTIVE'
                ? t('유효')
                : st === 'AUDIT_PENDING'
                ? t('심사 준비')
                : t('만료')}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('인증명, 인증번호, 기관 검색')}
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white"
            />
          </div>
          <button
            type="button"
            onClick={onOpenCreate}
            className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('인증 등록')}</span>
          </button>
        </div>
      </div>

      {/* 목록 테이블 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-xs text-neutral-400">{t('인증 목록 불러오는 중...')}</div>
        ) : certifications.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-400">{t('등록된 인증 내역이 없습니다.')}</div>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {certifications.map((cert) => {
              const wireframeHeader = formatWireframeHeader(
                cert.type,
                cert.body,
                cert.expires,
                cert.surveillance_dates
              );

              return (
                <div
                  key={cert.id}
                  className="p-4 flex items-center justify-between gap-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <CertificationStatusBadge status={cert.status} />
                      <UrgencyBadge
                        urgency={cert.urgencyInfo?.urgency}
                        daysUntilExpires={cert.urgencyInfo?.daysUntilExpires}
                        daysUntilSurveillance={cert.urgencyInfo?.daysUntilSurveillance}
                      />
                      <span className="font-bold text-sm text-neutral-900 dark:text-white truncate">
                        {cert.name}
                      </span>
                      <span className="text-xs text-neutral-400">({cert.cert_no})</span>
                    </div>
                    {/* WIREFRAME 핵심 조감도 한 줄 요약 */}
                    <p className="mt-1 font-mono text-xs text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800/60 px-2 py-0.5 rounded inline-block">
                      {wireframeHeader}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectDetail(cert)}
                      className="px-2.5 py-1 rounded border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100"
                    >
                      {t('상세보기')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectEdit(cert)}
                      className="p-1 rounded text-neutral-500 hover:text-neutral-800 hover:bg-neutral-100"
                      title={t('수정')}
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(cert)}
                      className="p-1 rounded text-neutral-400 hover:text-rose-600 hover:bg-neutral-100"
                      title={t('삭제')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
