"use client";

import React from "react";
import { ShieldCheck, Check, AlertCircle, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { MfaReauthForm } from "./mfa/MfaReauthForm";
import { MfaQrEnrollSection } from "./mfa/MfaQrEnrollSection";
import { MfaBackupCodesDisplay } from "./mfa/MfaBackupCodesDisplay";
import { useMfaSetup } from "./mfa/useMfaSetup";
import ModalPortal from "@/components/common/ModalPortal";

interface MfaSetupModalProps {
  isOpen: boolean;
  onClose?: () => void;
  isMandatory?: boolean;
  isReauthRequired?: boolean;
}

export default function MfaSetupModal({
  isOpen,
  onClose,
  isMandatory = false,
  isReauthRequired = false,
}: MfaSetupModalProps) {
  const { t } = useLanguage();
  const {
    step,
    setStep,
    password,
    setPassword,
    secretKey,
    otpauthUrl,
    verificationCode,
    setVerificationCode,
    backupCodes,
    loading,
    copied,
    codesCopied,
    handleReauthenticate,
    handleVerifyAndEnroll,
    handleCopyBackupCodes,
    handleDownloadBackupCodes,
    handleCopySecret,
  } = useMfaSetup(isOpen, isReauthRequired, onClose);

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-md max-h-[90vh] flex flex-col bg-white dark:bg-neutral-900 rounded-3xl p-6 md:p-8 shadow-2xl border border-neutral-200 dark:border-neutral-800 space-y-6 relative overflow-hidden">
        {onClose && !isMandatory && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-5 right-5 p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        <div className="flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-800 pb-4 shrink-0">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950/50 rounded-2xl text-indigo-600 dark:text-indigo-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
              {isReauthRequired ? t("2차인증 보안키 재설정") : t("2차인증 등록")}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {isMandatory
                ? t("고위험 권한 계정은 OTP 보안 인증이 필수입니다.")
                : t("구글 OTP / MS Authenticator 앱을 등록하세요.")}
            </p>
          </div>
        </div>

        <div className="overflow-y-auto flex-1 pr-1 space-y-6">
          {isMandatory && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {t("지점장 이상 또는 마스터 계정은 2차인증 등록을 완료해야 시스템 사용이 가능합니다.")}
              </span>
            </div>
          )}

          {step === "reauth" && (
            <MfaReauthForm
              password={password}
              setPassword={setPassword}
              loading={loading}
              onSubmit={handleReauthenticate}
              onCancel={onClose}
            />
          )}

          {step === "init" && (
            <div className="py-8 flex flex-col items-center justify-center space-y-3">
              <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-neutral-500 font-medium">
                {t("보안키 생성 중...")}
              </p>
            </div>
          )}

          {step === "qr" && (
            <MfaQrEnrollSection
              otpauthUrl={otpauthUrl}
              secretKey={secretKey}
              copied={copied}
              onCopySecret={handleCopySecret}
              verificationCode={verificationCode}
              setVerificationCode={setVerificationCode}
              loading={loading}
              onSubmit={handleVerifyAndEnroll}
              onClose={onClose}
            />
          )}

          {step === "backup-codes" && (
            <MfaBackupCodesDisplay
              backupCodes={backupCodes}
              codesCopied={codesCopied}
              onCopyCodes={handleCopyBackupCodes}
              onDownloadCodes={handleDownloadBackupCodes}
              onFinish={() => {
                setStep("success");
                setTimeout(() => {
                  if (onClose) onClose();
                }, 1500);
              }}
            />
          )}

          {step === "success" && (
            <div className="py-8 flex flex-col items-center justify-center space-y-3 text-center">
              <div className="p-3 bg-emerald-100 dark:bg-emerald-950/50 rounded-full text-emerald-600 dark:text-emerald-400">
                <Check className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
                {t("2차인증 등록 완료")}
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {t("2차인증 설정이 안전하게 완료되었습니다.")}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
