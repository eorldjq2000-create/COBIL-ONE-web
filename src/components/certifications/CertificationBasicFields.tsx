"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

export interface CertificationFormData {
  type: string;
  name: string;
  body: string;
  certNo: string;
  sourceId?: string;
  issued: string;
  expires: string;
  costWon: number;
  notes: string;
}

interface CertificationBasicFieldsProps {
  data: CertificationFormData;
  onChange: (patch: Partial<CertificationFormData>) => void;
}

export function CertificationBasicFields({
  data,
  onChange,
}: CertificationBasicFieldsProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
            {t('인증 종류')}
          </label>
          <input
            type="text"
            required
            value={data.type}
            onChange={(e) => onChange({ type: e.target.value })}
            placeholder={t('예: ISO 9001, KC, CE')}
            className="w-full px-3 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
            {t('인증기관')}
          </label>
          <input
            type="text"
            required
            value={data.body}
            onChange={(e) => onChange({ body: e.target.value })}
            placeholder={t('예: 한국표준협회(KSA), KTL')}
            className="w-full px-3 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
            {t('인증명')}
          </label>
          <input
            type="text"
            required
            value={data.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder={t('예: 품질경영시스템 인증')}
            className="w-full px-3 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
            {t('인증번호')}
          </label>
          <input
            type="text"
            required
            value={data.certNo}
            onChange={(e) => onChange({ certNo: e.target.value })}
            placeholder={t('인증번호 입력')}
            className="w-full px-3 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
          {t('연계 대상 ID (source_id) *')}
        </label>
        <input
          type="text"
          required
          value={data.sourceId || ''}
          onChange={(e) => onChange({ sourceId: e.target.value })}
          placeholder={t('연계 대상 ID 입력 (예: 품목 ID, 공정 ID)')}
          className="w-full px-3 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
            {t('발급일자')}
          </label>
          <input
            type="date"
            required
            value={data.issued}
            onChange={(e) => onChange({ issued: e.target.value })}
            className="w-full px-3 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
            {t('만료일자')}
          </label>
          <input
            type="date"
            required
            value={data.expires}
            onChange={(e) => onChange({ expires: e.target.value })}
            className="w-full px-3 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
          {t('인증 및 심사 비용 (원)')}
        </label>
        <input
          type="number"
          min="0"
          value={data.costWon}
          onChange={(e) => onChange({ costWon: Number(e.target.value) || 0 })}
          className="w-full px-3 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
          {t('비고 / 특이사항')}
        </label>
        <textarea
          rows={2}
          value={data.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          placeholder={t('인증 범위, 특이사항 입력')}
          className="w-full px-3 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white"
        />
      </div>
    </div>
  );
}
