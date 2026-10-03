"use client";

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '@/contexts/LanguageContext';
import { useStaffInvites, StaffInvitePreviewResponse, StaffInviteCommitResponse } from '@/hooks/hr/useStaffInvites';
import { downloadInviteTemplate, downloadInviteErrors } from '@/lib/hr/staffInvites/inviteExcel';
import { StaffInvitePreview } from './StaffInvitePreview';
import { StaffInviteResult } from './StaffInviteResult';
import { InviteModuleStep } from './InviteModuleStep';
import { X, UploadCloud, Download, FileSpreadsheet, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

interface StaffInviteImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function StaffInviteImportModal({ isOpen, onClose, onSuccess }: StaffInviteImportModalProps) {
  const { t } = useLanguage();
  const [mounted, setMounted] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedModules, setSelectedModules] = useState<string[]>([
    'core', 'sales', 'finance', 'production', 'hr', 'approval'
  ]);
  const [previewData, setPreviewData] = useState<StaffInvitePreviewResponse | null>(null);
  const [commitResult, setCommitResult] = useState<StaffInviteCommitResponse | null>(null);
  const [isCommitting, setIsCommitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { loading: isPreviewing, error, setError, preview, commit } = useStaffInvites();

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (isOpen) {
      setStep(1); setSelectedFile(null); setPreviewData(null);
      setCommitResult(null); setError(null); setIsCommitting(false);
    }
  }, [isOpen, setError]);

  if (!mounted || !isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (selectedModules.length === 0) {
      toast.error(t('최소 1개 이상의 모듈을 선택해야 합니다.'));
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    try {
      const data = await preview(file, selectedModules);
      setPreviewData(data);
      setStep(2);
    } catch { /* error handled by hook */ }
  };

  const handleCommit = async () => {
    if (!selectedFile) return;
    setIsCommitting(true);
    try {
      const res = await commit(selectedFile, selectedModules);
      setCommitResult(res);
      setStep(3);
      onSuccess?.();
    } catch { /* error handled by hook */ } finally {
      setIsCommitting(false);
    }
  };

  const handleModalClose = () => {
    if (step === 3) {
      if (window.confirm(t("코드는 이 화면을 닫으면 다시 확인할 수 없습니다. 정말 닫으시겠습니까?"))) onClose();
    } else {
      onClose();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div
        className={[
          "bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800",
          "rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]",
        ].join(" ")}
      >
        <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h2 className="text-base font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-blue-600" />
              {t("엑셀로 직원 등록")}
            </h2>
            <div className="flex items-center gap-2 text-xs font-semibold mt-1">
              <span className={step === 1 ? "text-blue-600" : "text-neutral-400"}>1 {t("업로드")}</span>
              <span className="text-neutral-300">›</span>
              <span className={step === 2 ? "text-blue-600" : "text-neutral-400"}>2 {t("확인")}</span>
              <span className="text-neutral-300">›</span>
              <span className={step === 3 ? "text-blue-600" : "text-neutral-400"}>3 {t("코드 받기")}</span>
            </div>
          </div>
          <button type="button" onClick={handleModalClose} className="p-1 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto">
          {step === 1 && (
            <div className="space-y-4 text-xs">
              <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                {t("직원 명부가 있는 엑셀을 올리면, 직원마다 가입 코드가 만들어집니다. 직원은 코드로 가입하면 이름·직급·입사일이 이미 채워지고 승인 없이 바로 사용할 수 있습니다.")}
              </p>
              <div>
                <button
                  type="button"
                  onClick={async () => {
                    try { await downloadInviteTemplate(); } catch { toast.error(t("양식 다운로드에 실패했습니다.")); }
                  }}
                  className={[
                    "px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800",
                    "text-neutral-700 dark:text-neutral-200 rounded-lg font-semibold flex items-center gap-1.5",
                  ].join(" ")}
                >
                  <Download className="w-3.5 h-3.5 text-blue-600" /> {t("양식 다운로드 (.xlsx)")}
                </button>
              </div>
              <InviteModuleStep selectedModules={selectedModules} onChange={setSelectedModules} />
              <div
                onClick={() => fileInputRef.current?.click()}
                className={[
                  "border-2 border-dashed border-neutral-300 dark:border-neutral-700 hover:border-blue-500",
                  "rounded-2xl p-8 flex flex-col items-center justify-center gap-2 cursor-pointer bg-neutral-50 dark:bg-neutral-950",
                ].join(" ")}
              >
                <UploadCloud className="w-10 h-10 text-neutral-400" />
                <p className="font-semibold text-neutral-700 dark:text-neutral-300">
                  {isPreviewing ? t("파일 검증 중...") : t("엑셀 파일을 끌어다 놓거나 클릭하여 선택")}
                </p>
                <p className="text-neutral-400">.xlsx / .xls · 10MB · {t("최대 400명")}</p>
                <input ref={fileInputRef} type="file" accept=".xlsx, .xls" onChange={handleFileChange} disabled={isPreviewing} className="hidden" />
              </div>
              <p className="text-neutral-500 dark:text-neutral-400">ⓘ {t("주민등록번호·계좌번호 열은 읽지 않고 저장하지 않습니다.")}</p>
              {error && (
                <div
                  className={[
                    "p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900",
                    "rounded-xl text-rose-700 dark:text-rose-400 flex items-center gap-2",
                  ].join(" ")}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </div>
          )}

          {step === 2 && previewData && (
            <StaffInvitePreview
              previewData={previewData}
              onBack={() => { setStep(1); setSelectedFile(null); }}
              onCommit={handleCommit}
              onDownloadErrors={async () => {
                try { await downloadInviteErrors(previewData.rows); } catch { toast.error(t("오류 행 다운로드에 실패했습니다.")); }
              }}
              isCommitting={isCommitting}
            />
          )}

          {step === 3 && commitResult && (
            <StaffInviteResult result={commitResult} onClose={onClose} />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
