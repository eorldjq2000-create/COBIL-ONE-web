"use client";

import React, { useState, useEffect } from "react";
import { auth } from "@/lib/firebase";
import { EmailAuthProvider, reauthenticateWithCredential } from "firebase/auth";
import { ShieldCheck, Copy, Check, AlertCircle, X, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { QRCodeSVG } from "qrcode.react";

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
  const [step, setStep] = useState<"reauth" | "init" | "qr" | "backup-codes" | "success">("init");
  const [password, setPassword] = useState<string>("");
  const [secretKey, setSecretKey] = useState<string>("");
  const [otpauthUrl, setOtpauthUrl] = useState<string>("");
  const [verificationCode, setVerificationCode] = useState<string>("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [codesCopied, setCodesCopied] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setPassword("");
      setVerificationCode("");
      setSecretKey("");
      setOtpauthUrl("");
      setBackupCodes([]);
      setCopied(false);
      setCodesCopied(false);

      if (isReauthRequired) {
        setStep("reauth");
      } else {
        setStep("init");
        generateSecret();
      }
    }
  }, [isOpen, isReauthRequired]);

  const handleReauthenticate = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || !user.email) {
      toast.error(t("로그인 사용자 정보를 찾을 수 없습니다."));
      return;
    }
    if (!password) {
      toast.error(t("비밀번호를 입력해주세요."));
      return;
    }

    setLoading(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, password);
      await reauthenticateWithCredential(user, credential);
      setPassword("");
      setStep("init");
      await generateSecret();
    } catch (err: any) {
      console.error("Reauthentication error:", err);
      toast.error(t("비밀번호가 일치하지 않거나 인증에 실패했습니다."));
    } finally {
      setLoading(false);
    }
  };

  const generateSecret = async () => {
    const user = auth.currentUser;
    if (!user) {
      toast.error(t("로그인이 필요합니다."));
      return;
    }
    setLoading(true);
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
        throw new Error(data.message || data.error || t("2차인증 설정 준비 중 오류가 발생했습니다."));
      }

      setSecretKey(data.secret);
      setOtpauthUrl(data.otpauthUrl);
      setStep("qr");
    } catch (err: any) {
      console.error("MFA secret setup error:", err);
      toast.error(err.message || t("2차인증 설정 준비 중 오류가 발생했습니다."));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyAndEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || !secretKey) return;

    if (verificationCode.trim().length !== 6) {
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
        body: JSON.stringify({
          secret: secretKey,
          code: verificationCode.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || t("2차인증 등록 실패"));
      }

      toast.success(t("2차인증이 성공적으로 등록되었습니다."));

      if (data.backupCodes && Array.isArray(data.backupCodes)) {
        setBackupCodes(data.backupCodes);
        setStep("backup-codes");
      } else {
        setStep("success");
        setTimeout(() => {
          if (onClose) onClose();
        }, 1500);
      }
    } catch (err: any) {
      console.error("MFA verify and enroll error:", err);
      toast.error(err.message || t("2차인증 등록 실패: ") + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyBackupCodes = () => {
    if (backupCodes.length > 0) {
      navigator.clipboard.writeText(backupCodes.join("\n"));
      setCodesCopied(true);
      setTimeout(() => setCodesCopied(false), 2000);
      toast.success(t("백업 코드가 복사되었습니다."));
    }
  };

  const handleDownloadBackupCodes = () => {
    if (backupCodes.length > 0) {
      const text = `[COBIL-ONE MFA Backup Codes]\nGenerated: ${new Date().toLocaleString()}\n\n${backupCodes.join("\n")}\n\n* Keep these codes safe. Each code can only be used once.`;
      const blob = new Blob([text], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "cobil_mfa_backup_codes.txt";
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleFinishBackupCodes = () => {
    setStep("success");
    setTimeout(() => {
      if (onClose) onClose();
    }, 1500);
  };

  const handleCopySecret = () => {
    if (secretKey) {
      navigator.clipboard.writeText(secretKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success(t("보안키가 복사되었습니다."));
    }
  };

  if (!isOpen) return null;

  return (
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
                ? t("고위험 권한 계정은 TOTP 보안 인증이 필수입니다.")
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
            <form onSubmit={handleReauthenticate} className="space-y-4">
              <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/50 rounded-xl flex items-start gap-2 text-xs text-indigo-800 dark:text-indigo-300">
                <KeyRound className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
                <span>
                  {t("보안 강화를 위해 현재 계정의 비밀번호를 재입력해야 보안키 재설정을 진행할 수 있습니다.")}
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                  {t("현재 비밀번호")}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition text-sm text-neutral-900 dark:text-white"
                  required
                  autoFocus
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                {onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 py-3 px-4 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-semibold text-sm rounded-xl transition"
                  >
                    {t("취소")}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={loading || !password}
                  className="flex-1 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl shadow-lg shadow-indigo-500/20 transition flex items-center justify-center gap-2"
                >
                  {loading && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                  {t("비밀번호 확인 및 다음")}
                </button>
              </div>
            </form>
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

              <form onSubmit={handleVerifyAndEnroll} className="space-y-4 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                    {t("인증 앱에 표시된 6자리 코드")}
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className="w-full text-center tracking-[0.5em] text-lg font-mono px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition"
                    required
                  />
                  <div className="grid grid-cols-3 gap-2 mt-3">
                    {['1','2','3','4','5','6','7','8','9'].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setVerificationCode((prev) => (prev.length < 6 ? prev + n : prev))}
                        className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-lg font-semibold text-neutral-800 dark:text-neutral-200 transition"
                      >
                        {n}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setVerificationCode('')}
                      className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-xs font-semibold text-neutral-500 dark:text-neutral-400 transition"
                    >
                      {t("지우기")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerificationCode((prev) => (prev.length < 6 ? prev + '0' : prev))}
                      className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-lg font-semibold text-neutral-800 dark:text-neutral-200 transition"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerificationCode((prev) => prev.slice(0, -1))}
                      className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-xs font-semibold text-neutral-500 dark:text-neutral-400 transition"
                    >
                      ←
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  {onClose && (
                    <button
                      type="button"
                      onClick={onClose}
                      className="flex-1 py-3 px-4 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-semibold text-sm rounded-xl transition"
                    >
                      {t("취소")}
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={loading || verificationCode.length !== 6}
                    className="flex-1 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl shadow-lg shadow-indigo-500/20 transition flex items-center justify-center gap-2"
                  >
                    {loading && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                    {t("인증 및 등록 완료")}
                  </button>
                </div>
              </form>
            </div>
          )}

          {step === "backup-codes" && (
            <div className="space-y-5">
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {t("백업 코드(1회용 복구 코드)입니다. 안전한 곳에 보관하세요. 이 모달을 닫으면 다시 확인할 수 없습니다.")}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 p-4 bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl font-mono text-xs text-center text-neutral-800 dark:text-neutral-200">
                {backupCodes.map((c, i) => (
                  <div key={i} className="py-1 px-2 bg-white dark:bg-neutral-800 rounded-lg shadow-sm">
                    {c}
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyBackupCodes}
                  className="flex-1 py-2.5 px-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5"
                >
                  {codesCopied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                  {t("코드 전체 복사")}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadBackupCodes}
                  className="flex-1 py-2.5 px-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5"
                >
                  {t("텍스트 파일 다운로드")}
                </button>
              </div>

              <button
                type="button"
                onClick={handleFinishBackupCodes}
                className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl shadow-lg shadow-indigo-500/20 transition"
              >
                {t("안전하게 저장했습니다")}
              </button>
            </div>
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
  );
}
