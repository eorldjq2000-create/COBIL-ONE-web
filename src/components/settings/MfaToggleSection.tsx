"use client";

import React, { useState } from "react";
import { auth } from "@/lib/firebase";
import { ShieldCheck, ShieldAlert, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { useConfirm } from "@/components/common/confirm/useConfirm";
import MfaSetupModal from "./MfaSetupModal";
import { AppUser } from "@/contexts/auth/types";
import { isMfaMandatory } from "@/lib/mfaPolicy";

interface MfaToggleSectionProps {
  appUser: AppUser | null;
}

export default function MfaToggleSection({ appUser }: MfaToggleSectionProps) {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const [isSetupOpen, setIsSetupOpen] = useState<boolean>(false);
  const [isReauthRequired, setIsReauthRequired] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);

  const isMandatory = isMfaMandatory(appUser);
  const isEnrolled = appUser?.mfa_enabled === true;

  const handleOpenSetup = (reauth: boolean = false) => {
    setIsReauthRequired(reauth);
    setIsSetupOpen(true);
  };

  const handleUnenroll = async () => {
    const user = auth.currentUser;
    if (!user) return;

    if (isMandatory) {
      toast.error(t("지점장 이상 계정은 2차인증 해제가 불가능합니다."));
      return;
    }

    if (!(await confirm({ message: t("2차인증을 해제하시겠습니까? 계정 보안이 약화될 수 있습니다."), danger: true }))) {
      return;
    }

    const code = window.prompt(t("현재 OTP 6자리 또는 백업 코드를 입력해주세요."));
    if (!code || !code.trim()) {
      return;
    }

    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/auth/mfa/unenroll", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ code: code.trim() }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || t("2차인증 해제 중 오류가 발생했습니다."));
      }

      toast.success(t("2차인증 해제가 완료되었습니다."));
    } catch (err: any) {
      console.error("MFA unenroll error:", err);
      toast.error(err.message || t("2차인증 해제 중 오류가 발생했습니다."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-4">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className={`p-3 rounded-2xl ${isEnrolled ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400" : "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400"}`}>
            {isEnrolled ? <ShieldCheck className="w-6 h-6" /> : <ShieldAlert className="w-6 h-6" />}
          </div>
          <div>
            <h3 className="font-bold text-neutral-900 dark:text-white text-base flex items-center gap-2">
              {t("2차인증(인증앱)")}
              {isMandatory && (
                <span className="px-2 py-0.5 text-[10px] font-semibold bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 rounded-full border border-red-200 dark:border-red-800">
                  {t("필수 규정")}
                </span>
              )}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {t("로그인 시 1차 비밀번호 외에 Google Authenticator 등의 6자리 OTP 보안 코드를 추가 검증합니다.")}
            </p>
          </div>
        </div>

        <div>
          {isEnrolled ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold text-xs rounded-xl border border-emerald-200 dark:border-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              {t("보안 활성화됨")}
            </span>
          ) : (
            <button
              onClick={() => handleOpenSetup(false)}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow transition"
            >
              {t("2차인증 설정하기")}
            </button>
          )}
        </div>
      </div>

      {isMandatory && !isEnrolled && (
        <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl flex items-center gap-2 text-xs text-red-800 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>
            {t("RankWeight 80 이상(지점장/이사/대표) 계정은 보안 강화를 위해 2차인증 등록이 필수입니다.")}
          </span>
        </div>
      )}

      {isEnrolled && (
        <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between text-xs">
          <div className="text-neutral-600 dark:text-neutral-400">
            {t("등록된 인증 방식")}: <span className="font-semibold text-neutral-800 dark:text-neutral-200">{t("Google Authenticator / OTP")}</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => handleOpenSetup(true)}
              disabled={loading}
              className="text-indigo-600 hover:text-indigo-700 dark:hover:text-indigo-400 font-medium underline"
            >
              {t("보안키 재설정")}
            </button>
            {!isMandatory && (
              <button
                onClick={handleUnenroll}
                disabled={loading}
                className="text-red-500 hover:text-red-600 dark:hover:text-red-400 font-medium underline"
              >
                {t("2차인증 해제")}
              </button>
            )}
          </div>
        </div>
      )}

      <MfaSetupModal
        isOpen={isSetupOpen}
        onClose={() => {
          setIsSetupOpen(false);
        }}
        isMandatory={isMandatory}
        isReauthRequired={isReauthRequired}
      />
    </div>
  );
}
