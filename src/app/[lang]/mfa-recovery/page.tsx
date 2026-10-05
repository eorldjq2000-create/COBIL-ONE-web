"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { isSignInWithEmailLink, signInWithEmailLink } from "firebase/auth";
import { useRouter } from "next/navigation";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { toast } from "sonner";
import { QRCodeSVG } from "qrcode.react";
import { ShieldCheck, Copy, Check } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { MfaNumericKeypad } from "@/components/settings/mfa/MfaNumericKeypad";
import { MfaBackupCodesDisplay } from "@/components/settings/mfa/MfaBackupCodesDisplay";
import { MfaRecoveryEmailForm } from "@/components/settings/mfa/MfaRecoveryEmailForm";

export default function MfaRecoveryPage() {
  const router = useLocalizedRouter();
  const { t } = useLanguage();

  const [status, setStatus] = useState<"verifying" | "need-email" | "ready" | "backup-codes" | "success">("verifying");
  const [emailInput, setEmailInput] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [otpauthUrl, setOtpauthUrl] = useState("");
  const [code, setCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [codesCopied, setCodesCopied] = useState(false);

  useEffect(() => {
    const run = async () => {
      if (!isSignInWithEmailLink(auth, window.location.href)) {
        toast.error(t("유효하지 않은 복구 링크입니다."));
        router.push("/login");
        return;
      }
      const email = window.localStorage.getItem("mfaRecoveryEmail");
      if (!email) {
        setStatus("need-email");
        return;
      }
      await completeSignIn(email);
    };
    run();
  }, []);

  const completeSignIn = async (emailToUse: string) => {
    setLoading(true);
    try {
      await signInWithEmailLink(auth, emailToUse, window.location.href);
      window.localStorage.removeItem("mfaRecoveryEmail");
      await generateSecret();
    } catch (err: any) {
      console.error("Email link sign in error:", err);
      toast.error(t("이메일 인증에 실패했습니다: ") + (err.message || ""));
      setStatus("need-email");
    } finally {
      setLoading(false);
    }
  };

  const handleManualEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) {
      toast.error(t("이메일을 입력해주세요."));
      return;
    }
    completeSignIn(emailInput.trim());
  };

  const generateSecret = async () => {
    const user = auth.currentUser;
    if (!user) {
      toast.error(t("사용자 인증 정보를 찾을 수 없습니다."));
      router.push("/ko/login");
      return;
    }
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/auth/mfa/setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(t("보안키 발급에 실패했습니다."));
        return;
      }
      setSecretKey(data.secret);
      setOtpauthUrl(data.otpauthUrl);
      setStatus("ready");
    } catch (err: any) {
      console.error("MFA secret setup error:", err);
      toast.error(t("보안키 발급 중 오류가 발생했습니다."));
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || code.trim().length !== 6) {
      toast.error(t("6자리 인증 코드를 올바르게 입력해주세요."));
      return;
    }
    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/auth/mfa/verify-and-enroll", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ secret: secretKey, code: code.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.message || t("인증에 실패했습니다."));
        return;
      }

      // 1. 등록 성공 즉시 백업코드를 먼저 표시
      if (data.backupCodes && Array.isArray(data.backupCodes)) {
        setBackupCodes(data.backupCodes);
        setStatus("backup-codes");
      } else {
        setStatus("success");
      }

      // 2. 그 다음 토큰 갱신 및 세션 재발급 시도 (실패해도 백업코드 화면 유지)
      try {
        if (!auth.currentUser) {
          toast.error(t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
          return;
        }

        const freshToken = await auth.currentUser.getIdToken(true);
        const sessionRes = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: freshToken, token: freshToken }),
        });
        if (!sessionRes.ok) {
          const sessionErr = await sessionRes.json().catch(() => ({}));
          toast.error(sessionErr.error || t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
        } else {
          localStorage.setItem(`mfa_verified_${auth.currentUser.uid}`, String(Date.now()));
          if (!data.backupCodes || !Array.isArray(data.backupCodes) || data.backupCodes.length === 0) {
            toast.success(t("2차인증이 재등록되었습니다. 다시 로그인해주세요."));
            setTimeout(() => router.push("/login"), 2000);
          }
        }
      } catch (sessionErr: any) {
        toast.error(sessionErr.message || t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
      }
    } catch (err: any) {
      console.error("MFA verify and enroll error:", err);
      toast.error(err.message || t("2차인증 재등록 중 오류가 발생했습니다."));
    } finally {
      setLoading(false);
    }
  };

  const handleCopySecret = () => {
    if (secretKey) {
      navigator.clipboard.writeText(secretKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success(t("보안키가 복사되었습니다."));
    }
  };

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
          <div className="space-y-5">
            <div className="flex flex-col items-center justify-center p-4 bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800">
              {otpauthUrl ? (
                <div className="p-4 bg-white rounded-2xl shadow-sm flex flex-col items-center">
                  <QRCodeSVG
                    value={otpauthUrl}
                    size={160}
                    level="M"
                    includeMargin={false}
                  />
                </div>
              ) : (
                <div className="w-40 h-40 flex items-center justify-center text-xs text-neutral-400">
                  {t("QR 코드 생성 실패")}
                </div>
              )}
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-3 text-center">
                {t("인증 앱(Google Authenticator, Microsoft Authenticator 등)으로 스캔하세요.")}
              </p>
            </div>

            {secretKey && (
              <div className="space-y-1">
                <label className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                  {t("수동 입력용 보안키")}
                </label>
                <div className="flex items-center gap-2 p-2.5 bg-neutral-100 dark:bg-neutral-800 rounded-xl">
                  <code className="text-xs font-mono break-all flex-1 text-neutral-800 dark:text-neutral-200">
                    {secretKey}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopySecret}
                    className="p-1.5 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg text-neutral-600 dark:text-neutral-300 transition"
                    title={t("복사")}
                  >
                    {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleVerify} className="space-y-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                  {t("인증 앱에 표시된 6자리 코드")}
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                  className="w-full text-center tracking-[0.5em] text-lg font-mono px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition"
                  required
                />
                <MfaNumericKeypad
                  onAppend={(digit) => setCode((prev) => (prev.length < 6 ? prev + digit : prev))}
                  onClear={() => setCode("")}
                  onBackspace={() => setCode((prev) => prev.slice(0, -1))}
                />
              </div>

              <button
                type="submit"
                disabled={loading || code.length !== 6}
                className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl shadow-lg shadow-indigo-500/20 transition flex items-center justify-center gap-2"
              >
                {loading && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {t("인증 및 재등록 완료")}
              </button>
            </form>
          </div>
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
