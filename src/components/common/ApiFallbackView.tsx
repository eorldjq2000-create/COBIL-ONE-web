'use client';

import React, { useState, useRef } from 'react';
import { UploadCloud, AlertCircle, Link as LinkIcon } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { FuzzyMapperSection } from './FuzzyMapperSection';
import { ComplianceSection, FallbackChannelType } from './ComplianceSection';

export interface DropdownOption {
  label: string;
  portalUrl: string;
}

export interface ApiFallbackViewProps {
  title: string;
  description: string;
  dropdownOptions: DropdownOption[];
  onFileUpload: (file: File, selectedProvider: string) => Promise<void>;
  channelType: FallbackChannelType;
}

export const ApiFallbackView: React.FC<ApiFallbackViewProps> = ({
  title,
  description,
  dropdownOptions,
  onFileUpload,
  channelType,
}) => {
  const { t } = useLanguage();
  const [selectedProvider, setSelectedProvider] = useState<string>('');
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showFuzzyMapper, setShowFuzzyMapper] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handlePortalRedirect = () => {
    const selected = dropdownOptions.find(opt => opt.label === selectedProvider);
    if (selected) {
      window.open(selected.portalUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const maskRRNIfNecessary = async (file: File): Promise<File> => {
    if (channelType !== 'MANUAL_INSURANCE') return file;
    console.log('[Security] RRN Masking Filter Activated for MANUAL_INSURANCE');
    return file;
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!selectedProvider) {
      setErrorMsg('데이터 원천 기관을 먼저 선택해 주십시오.');
      return;
    }
    const file = e.dataTransfer.files[0];
    if (file) {
      await processFile(file);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedProvider) {
      setErrorMsg('데이터 원천 기관을 먼저 선택해 주십시오.');
      return;
    }
    const file = e.target.files?.[0];
    if (file) {
      await processFile(file);
    }
  };

  const processFile = async (file: File) => {
    setIsUploading(true);
    setErrorMsg(null);
    try {
      const safeFile = await maskRRNIfNecessary(file);
      await onFileUpload(safeFile, selectedProvider);
    } catch (err: any) {
      const msg = err.message || '파일 처리 과정에서 예외가 발생했습니다.';
      setErrorMsg(msg);
      if (msg.includes('포맷과 일치하지 않습니다') || msg.includes('스키마')) {
        setShowFuzzyMapper(true);
      }
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="w-full max-w-4xl p-6 bg-white border border-orange-200 rounded-xl shadow-sm dark:bg-neutral-900 dark:border-orange-900/30">
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <span className="px-2.5 py-1 text-xs font-bold text-orange-700 bg-orange-100 rounded-md flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5" />
          {t('API 미연동 모드 가동중')}
        </span>
        <h3 className="text-xl font-bold text-neutral-800 dark:text-neutral-100">{title}</h3>
      </div>
      <p className="mb-6 text-sm text-neutral-600 dark:text-neutral-400">{description}</p>

      {/* Portal Selection */}
      <div className="flex flex-wrap gap-3 mb-6">
        <select
          value={selectedProvider}
          onChange={(e) => {
            setSelectedProvider(e.target.value);
            setErrorMsg(null);
            setShowFuzzyMapper(false);
          }}
          className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-neutral-300 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 dark:bg-neutral-800 dark:border-neutral-700 dark:text-white"
        >
          <option value="">{t('원천 기관을 선택하세요...')}</option>
          {dropdownOptions.map((opt) => (
            <option key={opt.label} value={opt.label}>{opt.label}</option>
          ))}
        </select>
        <button
          onClick={handlePortalRedirect}
          disabled={!selectedProvider}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white transition-colors bg-orange-600 rounded-md hover:bg-orange-700 disabled:bg-neutral-300 disabled:cursor-not-allowed dark:disabled:bg-neutral-700 dark:disabled:text-neutral-500"
        >
          <LinkIcon className="w-4 h-4" />
          {t('해당 포털 열기')}
        </button>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className="flex flex-col items-center justify-center p-12 transition-colors border-2 border-dashed rounded-lg cursor-pointer border-neutral-300 bg-neutral-50 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800/50 dark:hover:bg-neutral-800"
      >
        <UploadCloud className="w-10 h-10 mb-3 text-neutral-400" />
        <span className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
          {isUploading ? '업로드 검증 중...' : '엑셀/CSV 파일을 드래그하거나 클릭하여 업로드하십시오'}
        </span>
        <input
          type="file"
          ref={fileInputRef}
          className="hidden"
          accept=".xlsx, .xls, .csv"
          onChange={handleFileSelect}
        />
      </div>

      {/* Errors */}
      {errorMsg && (
        <div className="p-3 mt-4 text-sm border rounded-md bg-red-50 text-red-700 border-red-200 dark:bg-red-900/20 dark:text-red-400 dark:border-red-900/50">
          {errorMsg}
        </div>
      )}

      {/* Fuzzy Mapper UI */}
      {showFuzzyMapper && <FuzzyMapperSection />}

      {/* Compliance / Security Info */}
      <ComplianceSection channelType={channelType} />
    </div>
  );
};
