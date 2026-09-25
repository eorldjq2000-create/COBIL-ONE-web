"use client";

import React from 'react';
import { toast } from 'sonner';
import { useLanguage } from "@/contexts/LanguageContext";
import R2Uploader from '@/components/common/R2Uploader';
import { ExpenseAccountSelect, useApprovalFormBridge } from './ExpenseAccountSelect';

interface GeneralFormSectionProps {
  title: string;
  setTitle: (v: string) => void;
  amount: string;
  setAmount: (v: string) => void;
  isEnterpriseAuto: boolean;
  setIsEnterpriseAuto: (v: boolean) => void;
  content: string;
  setContent: (v: string) => void;
  fileAttachmentUrl: string;
  setFileAttachmentUrl: (v: string) => void;
  docType?: string;
  accountCode?: string;
  setAccountCode?: (v: string) => void;
}

export function GeneralFormSection({
  title,
  setTitle,
  amount,
  setAmount,
  isEnterpriseAuto,
  setIsEnterpriseAuto,
  content,
  setContent,
  fileAttachmentUrl,
  setFileAttachmentUrl,
  docType: propDocType,
  accountCode: propAccountCode,
  setAccountCode: propSetAccountCode
}: GeneralFormSectionProps) {
  const { t } = useLanguage();
  const bridge = useApprovalFormBridge();

  const effectiveDocType = propDocType || bridge.docType;
  const isExpenseDoc = effectiveDocType === '지출결의서';
  const effectiveAccountCode = propAccountCode !== undefined ? propAccountCode : bridge.accountCode;
  const handleAccountCodeChange = propSetAccountCode || bridge.setAccountCode;

  return (
    <div className="space-y-4 border-t dark:border-neutral-800 pt-4 animate-in slide-in-from-top-2">
      <div>
        <label htmlFor="generalformsection-input-1" className="text-xs text-gray-400 font-bold block mb-1">{t('기안 제목 *')}</label>
        <input id="generalformsection-input-1"
          required
          type="text"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder={t('예: 비품 구입에 따른 지출 청구')}
          className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
        />
      </div>

      <div>
        <label htmlFor="generalformsection-input-2" className="text-xs text-gray-400 font-bold block mb-1">
          {isExpenseDoc ? t('청구 금액 * (숫자만 기입)') : t('청구 금액 (선택 - 숫자만 기입)')}
        </label>
        <input id="generalformsection-input-2"
          required={isExpenseDoc}
          min={isExpenseDoc ? 1 : undefined}
          type="number"
          value={amount}
          onChange={e => setAmount(e.target.value)}
          placeholder={t('예: 350000')}
          className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
        />
      </div>

      {/* 지출결의서일 때만 비용 계정과목 선택 렌더링 */}
      {isExpenseDoc && (
        <ExpenseAccountSelect
          value={effectiveAccountCode}
          onChange={handleAccountCodeChange}
        />
      )}

      {/* 금액 기반 자동 전결선 적용 옵션: 지출결의서일 때는 숨김 */}
      {!isExpenseDoc && (
        <div className="p-3 bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/40 rounded-xl flex items-center gap-2">
          <input
            type="checkbox"
            id="isEnterpriseAuto"
            checked={isEnterpriseAuto}
            onChange={e => setIsEnterpriseAuto(e.target.checked)}
            className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
          />
          <label htmlFor="isEnterpriseAuto" className="text-xs font-bold text-purple-900 dark:text-purple-300 cursor-pointer">
            {t('금액 기반 엔터프라이즈 자동 전결선(팀장~대표이사) 적용')}
          </label>
        </div>
      )}

      <div>
        <label htmlFor="generalformsection-textarea-3" className="text-xs text-gray-400 font-bold block mb-1">{t('기안 상세 내용')}</label>
        <textarea id="generalformsection-textarea-3"
          value={content}
          onChange={e => setContent(e.target.value)}
          placeholder={t('결재권자가 파악할 수 있도록 구체적인 용도 및 비즈니스 의도를 기재해 주세요.')}
          className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-xs bg-transparent text-gray-800 dark:text-white focus:outline-none min-h-24"
        />
      </div>

      {/* R2 파일 첨부 컴포넌트 */}
      <div className="pt-1">
        <label className="text-xs text-gray-400 font-bold block mb-1.5">{t('증빙 서류/영수증 첨부 (Cloudflare R2)')}</label>
        <R2Uploader
          onUploadSuccess={(publicUrl) => {
            setFileAttachmentUrl(publicUrl);
            toast.success(t('증빙 파일이 성공적으로 업로드되었습니다.'));
          }}
        />
        {fileAttachmentUrl && (
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1.5 truncate">
            ✓ {t('첨부 완료')}: {fileAttachmentUrl}
          </p>
        )}
      </div>
    </div>
  );
}
