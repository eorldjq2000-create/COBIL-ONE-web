'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { operatorRequest, reauthenticateOperator } from '../../lib/auth/operatorClient';
import { t } from '../../contexts/authHelpers';
import { runReauth, runVerify, stepUpMessage } from './stepUp.logic';

export interface StepUpDialogViewProps {
  open: boolean;
  stage: 'password' | 'code';
  busy: boolean;
  errorText: string | null;
  onPassword(value: string): void;
  onSubmitPassword(): void;
  onCode(value: string): void;
  onSubmitCode(): void;
  onCancel(): void;
}

export function StepUpDialogView(props: StepUpDialogViewProps) {
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const isPassword = props.stage === 'password';
  useEffect(() => {
    if (!props.open) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector('input')?.focus();
    return () => previous?.focus();
  }, [props.open]);
  useEffect(() => {
    if (props.open) panel.current?.querySelector('input')?.focus();
  }, [props.open, props.stage, props.errorText]);
  if (!props.open) return null;
  return <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4">
    <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-guide`}
      className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl dark:bg-neutral-900 break-keep"
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.stopPropagation(); props.onCancel(); }
        if (event.key !== 'Tab') return;
        const controls = panel.current?.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled)');
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}>
      <h2 id={`${id}-title`} className="text-lg font-semibold">{t('보안 확인')}</h2>
      <p id={`${id}-guide`} className="mt-2 text-sm leading-relaxed">{t('5분 안에 비밀번호와 2차 인증 코드를 다시 확인해야 합니다.')}</p>
      {props.errorText && <div id={`${id}-error`} role="alert" className="mt-4 text-red-700">{props.errorText}</div>}
      <form className="mt-4 space-y-4"
        onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }}
        onSubmit={(event) => { event.preventDefault(); if (isPassword) props.onSubmitPassword(); else props.onSubmitCode(); }}>
        <label className="block" htmlFor={`${id}-input`}>{isPassword ? t('비밀번호') : t('2차 인증 코드')}</label>
        <input key={props.stage} id={`${id}-input`} name={isPassword ? 'password' : 'totp'} type={isPassword ? 'password' : 'text'}
          inputMode={isPassword ? undefined : 'numeric'} autoComplete={isPassword ? 'current-password' : 'one-time-code'} spellCheck={false}
          onChange={(event) => { if (isPassword) props.onPassword(event.target.value); else props.onCode(event.target.value); }} disabled={props.busy}
          aria-invalid={!!props.errorText} aria-describedby={props.errorText ? `${id}-error` : undefined}
          className="min-h-11 w-full rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-3 text-base focus-visible:ring-2" />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={props.onCancel} className="min-h-11 rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-4 focus-visible:ring-2">{t('취소')}</button>
          <button type="submit" disabled={props.busy} className="min-h-11 rounded bg-blue-700 hover:bg-blue-800 px-4 text-white focus-visible:ring-2 disabled:opacity-50">
            {props.busy ? (isPassword ? t('확인 중…') : t('인증 중…')) : (isPassword ? t('비밀번호 확인') : t('인증하기'))}
          </button>
        </div>
      </form>
    </div>
  </div>;
}

export function StepUpDialog(props: { open: boolean; onClose(): void; onSuccess(): void }) {
  const [stage, setStage] = useState<'password' | 'code'>('password');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const submitting = useRef(false);
  const reset = () => {
    generation.current++;
    controller.current?.abort();
    submitting.current = false;
    setPassword(''); setCode(''); setErrorText(null); setStage('password'); setBusy(false);
  };
  useEffect(() => { if (!props.open) reset(); return () => { generation.current++; controller.current?.abort(); }; }, [props.open]);
  const submit = async () => {
    if (submitting.current) return;
    submitting.current = true;
    const current = generation.current;
    controller.current = new AbortController();
    setBusy(true);
    setErrorText(null);
    const result = stage === 'password' ? await runReauth({
      reauth: async (value) => { await reauthenticateOperator(value, controller.current!.signal); },
      refreshToken: async () => {},
    }, password) : await runVerify({
      verify: async (value) => {
        const status = await operatorRequest('/api/admin/mfa/status', { signal: controller.current!.signal });
        const factorId = status.factors?.[0]?.id;
        if (!factorId) throw new Error('MFA_REQUIRED');
        await operatorRequest('/api/admin/mfa/verify', { method: 'POST', signal: controller.current!.signal, body: JSON.stringify({ factorId, code: value }) });
        const fresh = await operatorRequest('/api/admin/mfa/status', { signal: controller.current!.signal });
        return { status: 200, refreshToken: false, aal: fresh.aal, verifiedAt: fresh.verifiedAt };
      },
      refreshToken: async () => {},
    }, code);
    if (current !== generation.current) return;
    submitting.current = false;
    setBusy(false);
    if ('code' in result) { setErrorText(stepUpMessage(result.code)); return; }
    if (stage === 'password') { setPassword(''); setStage('code'); return; }
    reset();
    props.onSuccess();
    props.onClose();
  };
  if (typeof document === 'undefined') return null;
  return createPortal(<StepUpDialogView open={props.open} stage={stage} busy={busy} errorText={errorText}
    onPassword={setPassword} onCode={setCode} onSubmitPassword={submit} onSubmitCode={submit}
    onCancel={() => { reset(); props.onClose(); }} />, document.body);
}
