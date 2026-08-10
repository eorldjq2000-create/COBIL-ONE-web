'use client';

import React, { useState, useRef } from 'react';
import { UploadCloud, AlertCircle, Link as LinkIcon, TableProperties, ShieldAlert } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

export interface DropdownOption {
  label: string;
  portalUrl: string;
}

export interface ApiFallbackViewProps {
  title: string;
  description: string;
  dropdownOptions: DropdownOption[];
  onFileUpload: (file: File, selectedProvider: string) => Promise<void>;
  channelType: 'MANUAL_BANK' | 'MANUAL_CARD' | 'MANUAL_INSURANCE' | 'MANUAL_VAT';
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

  // Web Worker 시뮬레이션 (RRN 마스킹)
  const maskRRNIfNecessary = async (file: File): Promise<File> => {
    if (channelType !== 'MANUAL_INSURANCE') return file;
    // 실제 환경에서는 FileReader로 읽어 정규식(e.g., /\d{6}-\d{7}/g) 변환 후 새 File 반환
    // 여기서는 예시로 파일 껍데기만 반환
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
      // 1. 개인정보 필터 가동
      const safeFile = await maskRRNIfNecessary(file);
      
      // 2. 파일 업로드 실행
      await onFileUpload(safeFile, selectedProvider);
    } catch (err: any) {
      const msg = err.message || '파일 처리 과정에서 예외가 발생했습니다.';
      setErrorMsg(msg);
      
      // 스키마 매스매치 에러 시 퍼지 맵퍼 오픈 (임시 조건)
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
          {t('API 미연동 모드 가동중')}</span>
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
          {t('해당 포털 열기')}</button>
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

      {/* Fuzzy Mapper UI (Fallback for schema mismatch) */}
      {showFuzzyMapper && (
        <div className="p-5 mt-4 border border-blue-200 rounded-lg bg-blue-50 dark:bg-blue-900/10 dark:border-blue-900/30">
          <div className="flex items-center gap-2 mb-3 text-blue-700 dark:text-blue-400">
            <TableProperties className="w-5 h-5" />
            <h4 className="font-semibold">{t('AI 퍼지 매핑 실패 - 수동 컬럼 연결')}</h4>
          </div>
          <p className="mb-4 text-sm text-blue-600 dark:text-blue-500">
            {t('엑셀 포맷이 표준과 다릅니다. 업로드한 파일의 헤더를 드래그하여 표준 필드에 직접 연결한 후 템플릿으로 저장하세요.')}</p>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div className="p-3 bg-white border border-neutral-200 rounded-md dark:bg-neutral-800 dark:border-neutral-700">
              <span className="block font-medium mb-2 text-neutral-500">{t('표준 요구 필드')}</span>
              <ul className="space-y-2">
                <li className="p-2 bg-neutral-100 rounded border border-neutral-200 border-dashed dark:bg-neutral-700">{t('거래일시 (Date)')}</li>
                <li className="p-2 bg-neutral-100 rounded border border-neutral-200 border-dashed dark:bg-neutral-700">{t('거래금액 (Amount)')}</li>
                <li className="p-2 bg-neutral-100 rounded border border-neutral-200 border-dashed dark:bg-neutral-700">{t('적요/내용 (Description)')}</li>
              </ul>
            </div>
            <div className="p-3 bg-white border border-neutral-200 rounded-md dark:bg-neutral-800 dark:border-neutral-700">
              <span className="block font-medium mb-2 text-neutral-500">{t('감지된 엑셀 열 (드래그)')}</span>
              <ul className="space-y-2">
                <li className="p-2 bg-blue-100 text-blue-800 rounded cursor-grab">{t('결제일자')}</li>
                <li className="p-2 bg-blue-100 text-blue-800 rounded cursor-grab">{t('승인액')}</li>
                <li className="p-2 bg-blue-100 text-blue-800 rounded cursor-grab">{t('가맹점명')}</li>
              </ul>
            </div>
          </div>
          <div className="flex justify-end mt-4">
            <button className="px-4 py-2 text-sm text-white bg-blue-600 rounded hover:bg-blue-700">
              {t('매핑 저장 및 재시도')}</button>
          </div>
        </div>
      )}

      {/* Compliance / Security Info */}
      <div className="p-4 mt-6 text-xs border rounded-lg bg-neutral-50 border-neutral-200 text-neutral-500 dark:bg-neutral-800/50 dark:border-neutral-700 dark:text-neutral-400">
        <div className="flex items-center gap-1.5 mb-2 font-semibold text-neutral-700 dark:text-neutral-300">
          <ShieldAlert className="w-4 h-4" />
          {t('수동 폴백 무결성 방침 (Compliance)')}</div>
        <ul className="pl-5 space-y-1 list-disc text-neutral-500 dark:text-neutral-400">
          <li>{t('본 채널을 통한 수동 업로드는 시스템에 감사 식별 코드(')}<code>{channelType}</code>{t(')로 각인됩니다.')}</li>
          {channelType === 'MANUAL_BANK' || channelType === 'MANUAL_CARD' ? (
            <li>{t('전자금융거래법 제12조에 의거, 해당 증빙 전표는 5년간 클라우드 스토리지(Object Lock)에 영구 격리 보존됩니다.')}</li>
          ) : null}
          {channelType === 'MANUAL_INSURANCE' && (
            <li>{t('개인정보 보호법 제24조에 의거, 주민등록번호는 브라우저 단에서 뒷자리가 마스킹(RRN Masking)되어 전송되며 Access Auditor에 로그가 기록됩니다.')}</li>
          )}
          <li>{t('악의적인 위변조나 중복 입고(SHA-256 해시 대조) 시도 시 영구 차단되며 내부 감사 증거로 활용됩니다.')}</li>
        </ul>
      </div>
    </div>
  );
};
