"use client";

import React from "react";
import { KeyRound } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { MfaBackupCodeForm } from "./mfa/MfaBackupCodeForm";
import ModalPortal from "@/components/common/ModalPortal";
import { useMfaChallenge } from "./mfaChallenge/useMfaChallenge";
import { MfaTotpForm } from "./mfaChallenge/MfaTotpForm";

interface MfaChallengeModalProps {
  isOpen: boolean;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function MfaChallengeModal({
  isOpen,
  onSuccess,
  onCancel,
}: MfaChallengeModalProps) {
  const { t } = useLanguage();
  const {
    mode, setMode, code, setCode, backupCode, setBackupCode, loading,
    handleRequestRecovery, handleVerify, handleVerifyBackupCode,
  } = useMfaChallenge(isOpen, onSuccess);

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-6 md:p-8 shadow-2xl border border-neutral-200 dark:border-neutral-800 space-y-6">
        <div className="flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-800 pb-4">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950/50 rounded-2xl text-indigo-600 dark:text-indigo-400">
            <KeyRound className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
              {mode === "totp" ? t("2차 인증 (OTP)") : t("백업 코드로 로그인")}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {mode === "totp"
                ? t("인증 앱에 표시된 6자리 보안 코드를 입력하세요.")
                : t("발급받은 10자리 1회용 백업 코드를 입력하세요.")}
            </p>
          </div>
        </div>

        {mode === "totp" ? (
          <MfaTotpForm
            code={code}
            setCode={setCode}
            loading={loading}
            onSubmit={handleVerify}
            onUseBackupCode={() => setMode("backup-code")}
            onRequestRecovery={handleRequestRecovery}
            onCancel={onCancel}
          />
        ) : (
          <MfaBackupCodeForm
            backupCode={backupCode}
            setBackupCode={setBackupCode}
            loading={loading}
            onSubmit={handleVerifyBackupCode}
            onCancel={onCancel}
            onSwitchToTotp={() => setMode("totp")}
          />
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
