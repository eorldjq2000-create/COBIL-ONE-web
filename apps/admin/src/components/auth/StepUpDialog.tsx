"use client";

import React, { useState, useEffect } from 'react';
import { auth } from '@/lib/firebase';
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { runReauth, runVerify, stepUpMessage } from './stepUp.logic';

export interface StepUpDialogViewProps {
  open: boolean;
  stage: 'password' | 'code';
  busy: boolean;
  errorText: string | null;
  onPassword: (value: string) => void;
  onSubmitPassword: () => void;
  onCode: (value: string) => void;
  onSubmitCode: () => void;
  onCancel: () => void;
}

export function StepUpDialogView(props: StepUpDialogViewProps) {
  if (!props.open) return null;
  const isPassword = props.stage === 'password';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl dark:bg-neutral-900">
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">보안 확인</h2>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          5분 안에 비밀번호와 2차 인증 코드를 다시 확인해야 합니다.
        </p>
        {props.errorText && (
          <div role="alert" className="mt-4 rounded bg-red-50 p-2 text-sm text-red-600 dark:bg-red-950/50 dark:text-red-400">
            {props.errorText}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (isPassword) props.onSubmitPassword();
            else props.onSubmitCode();
          }}
          className="mt-4 space-y-4"
        >
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              {isPassword ? '비밀번호' : '2차 인증 코드'}
            </label>
            {isPassword ? (
              <input
                type="password"
                autoComplete="current-password"
                onChange={(e) => props.onPassword(e.target.value)}
                disabled={props.busy}
                className="mt-1 block w-full rounded border border-neutral-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800"
              />
            ) : (
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                onChange={(e) => props.onCode(e.target.value)}
                disabled={props.busy}
                className="mt-1 block w-full rounded border border-neutral-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800"
              />
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={props.onCancel}
              disabled={props.busy}
              className="rounded px-4 py-2 text-sm text-neutral-600 hover:bg-neutral-100 disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={props.busy}
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {props.busy ? (isPassword ? '확인 중...' : '인증 중...') : (isPassword ? '다음' : '확인')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function StepUpDialog(props: { open: boolean; onClose(): void; onSuccess(): void }) {
  const [stage, setStage] = useState<'password' | 'code'>('password');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const reset = () => {
    setPassword('');
    setCode('');
    setErrorText(null);
    setStage('password');
    setBusy(false);
  };

  useEffect(() => {
    if (!props.open) reset();
  }, [props.open]);

  const handleSubmitPassword = async () => {
    if (busy) return;
    setBusy(true);
    setErrorText(null);
    const user = auth.currentUser;
    if (!user || !user.email) {
      setErrorText(stepUpMessage('REAUTH_FAILED'));
      setPassword('');
      setBusy(false);
      return;
    }
    const res = await runReauth(
      {
        reauth: async (pwd) => {
          await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, pwd));
        },
        refreshToken: async () => {
          await user.getIdToken(true);
        },
      },
      password
    );
    setPassword('');
    setBusy(false);
    if ('code' in res) {
      setErrorText(stepUpMessage(res.code));
      return;
    }
    setStage('code');
    setErrorText(null);
  };

  const handleSubmitCode = async () => {
    if (busy) return;
    setBusy(true);
    setErrorText(null);
    const user = auth.currentUser;
    if (!user) {
      setErrorText(stepUpMessage('VERIFY_FAILED'));
      setCode('');
      setBusy(false);
      return;
    }
    const res = await runVerify(
      {
        verify: async (c) => {
          const token = await user.getIdToken();
          const r = await fetch('/api/admin/mfa/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ code: c }),
          });
          const data = await r.json().catch(() => ({}));
          return { status: r.status, refreshToken: data?.refreshToken === true };
        },
        refreshToken: async () => {
          await user.getIdToken(true);
        },
      },
      code
    );
    setCode('');
    setBusy(false);
    if ('code' in res) {
      setErrorText(stepUpMessage(res.code));
      return;
    }
    reset();
    props.onSuccess();
    props.onClose();
  };

  return (
    <StepUpDialogView
      open={props.open}
      stage={stage}
      busy={busy}
      errorText={errorText}
      onPassword={setPassword}
      onSubmitPassword={handleSubmitPassword}
      onCode={setCode}
      onSubmitCode={handleSubmitCode}
      onCancel={() => {
        reset();
        props.onClose();
      }}
    />
  );
}
