"use client";

import React, { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { auth } from '@/lib/firebase';
import { signOut } from 'firebase/auth';
import { ShieldCheck, Copy, Download, Check, AlertTriangle, Loader2, LogOut } from 'lucide-react';
import { toast } from 'sonner';

interface MfaEnrollPanelProps {
  onComplete: () => void;
  onCancel?: () => void;
  showLogout?: boolean;
}

export function MfaEnrollPanel({ onComplete, onCancel, showLogout = true }: MfaEnrollPanelProps) {
  const [step, setStep] = useState<'setup' | 'backup_codes'>('setup');
  const [otpauthUrl, setOtpauthUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [hasSaved, setHasSaved] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        setIsLoading(true);
        const user = auth.currentUser;
        if (!user) throw new Error('인증 세션이 유효하지 않습니다.');
        const token = await user.getIdToken();
        const res = await fetch('/api/admin/mfa/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '2차 인증 설정을 초기화할 수 없습니다.');
        if (isMounted) { setOtpauthUrl(data.otpauthUrl); setSecret(data.secret); setErrorMessage(null); }
      } catch (err: any) {
        if (isMounted) setErrorMessage(err.message || '설정 로딩 실패');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    })();
    return () => { isMounted = false; };
  }, []);

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) { setErrorMessage('6자리 숫자를 입력해주세요.'); return; }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('인증 세션이 없습니다.');
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/mfa/enroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '인증 등록에 실패했습니다.');
      if (data.refreshToken && auth.currentUser) await auth.currentUser.getIdToken(true);
      setBackupCodes(data.backupCodes || []);
      setStep('backup_codes');
      toast.success('2차 인증이 등록되었습니다. 백업 코드를 저장하세요.');
    } catch (err: any) {
      setErrorMessage(err.message || '등록 처리 실패');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyAll = () => {
    navigator.clipboard.writeText(backupCodes.join('\n'));
    setIsCopied(true);
    toast.success('백업 코드가 클립보드에 복사되었습니다.');
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([backupCodes.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cobil-admin-backup-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('백업 코드가 파일로 다운로드되었습니다.');
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center">
        <Loader2 className="w-8 h-8 text-blue-500 animate-spin mb-3" />
        <p className="text-sm text-neutral-500">2차 인증 등록 키를 생성하는 중입니다...</p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-xl p-6 md:p-8">
      {step === 'setup' ? (
        <div>
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center mb-3">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">관리자 2차 인증(OTP) 등록</h2>
            <p className="text-xs text-neutral-500 mt-1">인증기 앱(Google Authenticator 등)으로 QR 코드를 스캔하세요.</p>
          </div>
          <div className="flex flex-col items-center mb-5 p-4 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800">
            {otpauthUrl && <div className="p-3 bg-white rounded-lg shadow-sm"><QRCodeSVG value={otpauthUrl} size={150} level="M" /></div>}
            <div className="mt-3 text-center">
              <p className="text-[11px] text-neutral-400 mb-1">스캔이 어려운 경우 직접 입력</p>
              <div className="flex items-center justify-center gap-2">
                <code className="text-xs font-mono font-bold text-neutral-700 dark:text-neutral-300 tracking-wider">
                  {secret.match(/.{1,4}/g)?.join(' ') || secret}
                </code>
                <button type="button" onClick={() => { navigator.clipboard.writeText(secret); toast.success('시크릿 키가 복사되었습니다.'); }} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded text-neutral-400" title="키 복사">
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
          {errorMessage && <div className="mb-4 p-3 bg-red-50 dark:bg-red-950/40 text-red-600 text-xs rounded-lg border border-red-200 dark:border-red-900">{errorMessage}</div>}
          <form onSubmit={handleEnroll} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5 text-center">앱에 생성된 6자리 번호를 입력하여 등록을 완료하세요</label>
              <input type="text" inputMode="numeric" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="w-full text-center text-xl font-mono tracking-widest py-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" autoFocus />
            </div>
            <div className="flex gap-2">
              {onCancel && <button type="button" onClick={onCancel} className="flex-1 py-2.5 border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl text-xs font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-800">취소</button>}
              <button type="submit" disabled={isSubmitting || code.length !== 6} className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5">
                {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '등록 및 확인'}
              </button>
            </div>
          </form>
          {showLogout && !onCancel && (
            <div className="mt-4 text-center">
              <button type="button" onClick={() => signOut(auth)} className="text-xs text-neutral-400 hover:text-red-500 inline-flex items-center gap-1">
                <LogOut className="w-3 h-3" /> 로그아웃
              </button>
            </div>
          )}
        </div>
      ) : (
        <div>
          <div className="text-center mb-5">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">백업 코드를 반드시 저장하세요</h2>
            <p className="text-xs text-neutral-500 mt-1">기기 분실 시 로그인할 수 있는 1회용 백업 코드 10개입니다.</p>
          </div>
          <div className="p-4 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 mb-4">
            <div className="grid grid-cols-2 gap-2 text-center">
              {backupCodes.map((bCode, idx) => (
                <div key={idx} className="py-1 px-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded font-mono text-xs font-bold text-neutral-800 dark:text-neutral-200">{bCode}</div>
              ))}
            </div>
            <div className="flex gap-2 mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-800">
              <button type="button" onClick={handleCopyAll} className="flex-1 py-1.5 px-3 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 text-neutral-700 dark:text-neutral-200 rounded-lg text-xs font-medium flex items-center justify-center gap-1">
                {isCopied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />} 전체 복사
              </button>
              <button type="button" onClick={handleDownload} className="flex-1 py-1.5 px-3 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 text-neutral-700 dark:text-neutral-200 rounded-lg text-xs font-medium flex items-center justify-center gap-1">
                <Download className="w-3.5 h-3.5" /> .txt 다운로드
              </button>
            </div>
          </div>
          <div className="p-3 bg-yellow-50 dark:bg-yellow-950/40 border border-yellow-200 dark:border-yellow-900 text-yellow-800 dark:text-yellow-400 rounded-xl text-xs mb-4 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>이 코드는 다시 확인할 수 없습니다. 안전한 비밀번호 관리자 등에 즉시 보관하세요.</span>
          </div>
          <label className="flex items-center gap-2 mb-5 cursor-pointer text-xs font-medium text-neutral-800 dark:text-neutral-200">
            <input type="checkbox" checked={hasSaved} onChange={(e) => setHasSaved(e.target.checked)} className="rounded border-neutral-300 text-blue-600 focus:ring-blue-500 w-4 h-4" />
            <span>안전한 곳에 코드를 모두 저장했습니다.</span>
          </label>
          <button type="button" disabled={!hasSaved} onClick={onComplete} className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition-colors">
            완료
          </button>
        </div>
      )}
    </div>
  );
}
