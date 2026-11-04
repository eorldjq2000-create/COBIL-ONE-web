"use client";

import React, { useState } from 'react';
import { useAdminMfa } from '@/hooks/useAdminMfa';
import { MfaEnrollPanel } from '@/components/auth/MfaEnrollPanel';
import { ShieldCheck, KeyRound, RefreshCw, Copy, Download, Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export default function SecurityPage() {
  const { status, isLoading, refreshStatus, regenerateBackupCodes } = useAdminMfa();
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [newBackupCodes, setNewBackupCodes] = useState<string[] | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  const handleRegenerateCodes = async () => {
    if (!confirm('백업 코드를 재발급하시겠습니까?\n기존 코드는 모두 즉시 무효화됩니다.')) return;
    setIsRegenerating(true);
    try {
      const res = await regenerateBackupCodes();
      setNewBackupCodes(res.backupCodes);
      toast.success('새 백업 코드가 발급되었습니다.');
    } catch (err: any) {
      toast.error(err.message || '백업 코드 재발급에 실패했습니다.');
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleCopyNewCodes = () => {
    if (!newBackupCodes) return;
    navigator.clipboard.writeText(newBackupCodes.join('\n'));
    setIsCopied(true);
    toast.success('백업 코드가 클립보드에 복사되었습니다.');
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleDownloadNewCodes = () => {
    if (!newBackupCodes) return;
    const blob = new Blob([newBackupCodes.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cobil-admin-backup-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('백업 코드가 파일로 다운로드되었습니다.');
  };

  if (isLoading && !status) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <Loader2 className="w-8 h-8 text-blue-500 animate-spin mb-3" />
        <p className="text-sm text-neutral-500">보안 설정을 불러오는 중입니다...</p>
      </div>
    );
  }

  const isEnrolled = status?.enrolled === true;
  const msLeft = status?.grace?.msLeft ?? 0;
  const daysLeft = Math.max(1, Math.ceil(msLeft / 86400000));
  const loginsLeft = status?.grace?.loginsLeft ?? 0;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-7 h-7 text-blue-600 dark:text-blue-400" /> 보안 설정 (2차 인증)
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
          관리자 계정 보호를 위한 2차 인증(OTP) 및 비상 복구 백업 코드를 관리합니다.
        </p>
      </div>

      {isEnrolling ? (
        <div className="flex justify-center py-4">
          <MfaEnrollPanel onComplete={() => { setIsEnrolling(false); refreshStatus(); }} onCancel={() => setIsEnrolling(false)} showLogout={false} />
        </div>
      ) : newBackupCodes ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white mb-1">새 백업 코드가 발급되었습니다</h2>
          <p className="text-xs text-neutral-500 mb-4">기존 코드는 폐기되었으며 아래 1회용 코드 10개만 유효합니다. 즉시 안전한 곳에 저장하세요.</p>
          <div className="p-4 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 mb-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-center">
              {newBackupCodes.map((bCode, idx) => (
                <div key={idx} className="py-1 px-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded font-mono text-xs font-bold text-neutral-800 dark:text-neutral-200">
                  {bCode}
                </div>
              ))}
            </div>
            <div className="flex gap-2 mt-4 pt-3 border-t border-neutral-200 dark:border-neutral-800">
              <button type="button" onClick={handleCopyNewCodes} className="py-1.5 px-3 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 text-neutral-700 dark:text-neutral-200 rounded-lg text-xs font-medium flex items-center gap-1">
                {isCopied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />} 전체 복사
              </button>
              <button type="button" onClick={handleDownloadNewCodes} className="py-1.5 px-3 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 text-neutral-700 dark:text-neutral-200 rounded-lg text-xs font-medium flex items-center gap-1">
                <Download className="w-3.5 h-3.5" /> .txt 다운로드
              </button>
            </div>
          </div>
          <button type="button" onClick={() => setNewBackupCodes(null)} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold">
            확인 및 닫기
          </button>
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-neutral-100 dark:border-neutral-800">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="font-bold text-base text-neutral-900 dark:text-white">TOTP 2차 인증</span>
                {isEnrolled ? (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400 border border-green-200 dark:border-green-800">활성화됨</span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border border-amber-200 dark:border-amber-800">유예 기간 중 (미등록)</span>
                )}
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {isEnrolled ? '로그인 시 Google Authenticator 등 인증기 앱의 6자리 코드를 입력해야 합니다.' : `등록 유예: 남은 일수 ${daysLeft}일 또는 로그인 ${loginsLeft}회 남음.`}
              </p>
            </div>
            <div>
              {isEnrolled ? (
                <button type="button" onClick={() => setIsEnrolling(true)} className="px-4 py-2 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-200 rounded-xl text-xs font-semibold transition-colors">
                  인증기 재등록(교체)
                </button>
              ) : (
                <button type="button" onClick={() => setIsEnrolling(true)} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-sm">
                  지금 2차 인증 등록
                </button>
              )}
            </div>
          </div>

          {isEnrolled && (
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <KeyRound className="w-4 h-4 text-neutral-500" />
                  <span className="font-bold text-sm text-neutral-900 dark:text-white">1회용 백업 코드</span>
                  <span className="text-xs text-blue-600 dark:text-blue-400 font-semibold">{status?.backupCodesLeft ?? 0}개 남음</span>
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  인증기 앱을 사용할 수 없을 때 로그인할 수 있는 1회용 비상 복구 코드입니다.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRegenerateCodes}
                disabled={isRegenerating}
                className="px-4 py-2 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {isRegenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                백업 코드 재발급
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
