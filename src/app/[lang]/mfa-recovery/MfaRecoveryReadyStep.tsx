"use client";

import { QRCodeSVG } from "qrcode.react";
import { Copy, Check } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { MfaNumericKeypad } from "@/components/settings/mfa/MfaNumericKeypad";

/** MFA recovery: QR / secret key / 6-digit code step */
interface Props {
  otpauthUrl: string;
  secretKey: string;
  copied: boolean;
  onCopySecret: () => void;
  code: string;
  setCode: React.Dispatch<React.SetStateAction<string>>;
  loading: boolean;
  onVerify: (e: React.FormEvent) => void;
}

export function MfaRecoveryReadyStep({ otpauthUrl, secretKey, copied, onCopySecret, code, setCode, loading, onVerify }: Props) {
  const { t } = useLanguage();
  return (
    <div className="space-y-5">
      {otpauthUrl && <div className="flex flex-col items-center justify-center p-4 bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800">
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
      </div>}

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
              onClick={onCopySecret}
              className="p-3 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg focus-visible:ring-2"
              title={t("복사")}
              aria-label={t("복사")}
            >
              {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
        </div>
      )}

      <form onSubmit={onVerify} className="space-y-4 pt-2">
        <div>
          <label htmlFor="recovery-code" className="block text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
            {t("인증 앱에 표시된 6자리 코드")}
          </label>
          <input
            id="recovery-code"
            name="one-time-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            spellCheck={false}
            type="text"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="123456"
            className="w-full text-center tracking-[0.5em] text-lg font-mono px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus-visible:ring-2 focus-visible:ring-indigo-500 outline-none"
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
          className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 focus-visible:ring-2 disabled:opacity-50 text-white font-semibold text-base rounded-xl flex items-center justify-center gap-2"
        >
          {loading && <div aria-hidden="true" className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />}
          {t('auth.mfa.verify')}
        </button>
      </form>
    </div>
  );
}
