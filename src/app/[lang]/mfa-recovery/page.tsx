"use client";

import { toast } from "sonner";
import { ShieldCheck, Check } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { MfaBackupCodesDisplay } from "@/components/settings/mfa/MfaBackupCodesDisplay";
import { MfaRecoveryEmailForm } from "@/components/settings/mfa/MfaRecoveryEmailForm";
import { useMfaRecovery } from "./useMfaRecovery";
import { MfaRecoveryReadyStep } from "./MfaRecoveryReadyStep";

export default function MfaRecoveryPage() {
  const { t } = useLanguage();
  const {
    router, status, setStatus, emailInput, setEmailInput, secretKey, otpauthUrl,
    code, setCode, backupCodes, loading, copied, codesCopied, setCodesCopied,
    handleManualEmailSubmit, handleVerify, handleCopySecret,
  } = useMfaRecovery();

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-neutral-50 dark:bg-neutral-950">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-6 md:p-8 shadow-2xl border border-neutral-200 dark:border-neutral-800 space-y-6 relative overflow-hidden">
        <div className="flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-800 pb-4">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950/50 rounded-2xl text-indigo-600 dark:text-indigo-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
              {t("2차 인증 (OTP) 복구 및 재등록")}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {t("이메일 인증을 통해 OTP 보안키를 재설정합니다.")}
            </p>
          </div>
        </div>

        {status === "verifying" && (
          <div className="py-12 flex flex-col items-center justify-center space-y-3">
            <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-neutral-500 font-medium">
              {t("이메일 복구 링크 검증 중...")}
            </p>
          </div>
        )}

        {status === "need-email" && (
          <MfaRecoveryEmailForm
            emailInput={emailInput}
            setEmailInput={setEmailInput}
            loading={loading}
            onSubmit={handleManualEmailSubmit}
          />
        )}

        {status === "ready" && (
          <MfaRecoveryReadyStep
            otpauthUrl={otpauthUrl}
            secretKey={secretKey}
            copied={copied}
            onCopySecret={handleCopySecret}
            code={code}
            setCode={setCode}
            loading={loading}
            onVerify={handleVerify}
          />
        )}

        {status === "backup-codes" && (
          <MfaBackupCodesDisplay
            backupCodes={backupCodes}
            codesCopied={codesCopied}
            onCopyCodes={() => {
              if (backupCodes.length > 0) {
                navigator.clipboard.writeText(backupCodes.join("\n"));
                setCodesCopied(true);
                setTimeout(() => setCodesCopied(false), 2000);
                toast.success(t("백업 코드가 복사되었습니다."));
              }
            }}
            onDownloadCodes={() => {
              if (backupCodes.length > 0) {
                const text = `[COBIL-ONE MFA Backup Codes]\nGenerated: ${new Date().toLocaleString(undefined, { timeZone: 'Asia/Seoul' })}\n\n${backupCodes.join("\n")}\n\n* Keep these codes safe. Each code can only be used once.`;
                const blob = new Blob([text], { type: "text/plain" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "cobil_mfa_backup_codes.txt";
                a.click();
                URL.revokeObjectURL(url);
              }
            }}
            onFinish={() => {
              setStatus("success");
              toast.success(t("2차인증이 재등록되었습니다. 다시 로그인해주세요."));
              setTimeout(() => router.push("/login"), 1500);
            }}
          />
        )}

        {status === "success" && (
          <div className="py-8 flex flex-col items-center justify-center space-y-3 text-center">
            <div className="p-3 bg-emerald-100 dark:bg-emerald-950/50 rounded-full text-emerald-600 dark:text-emerald-400">
              <Check className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
              {t("2차인증 재등록 완료")}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {t("2차인증 설정이 안전하게 완료되었습니다. 로그인 페이지로 이동합니다.")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
