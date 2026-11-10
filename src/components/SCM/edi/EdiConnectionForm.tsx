'use client';

import React, { useState, useEffect } from 'react';
import { Check, Shield, Key } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { EdiPartner, validateConnection, ediMessageFor, lastTestLabel } from './ediPartner.logic';
import EdiSecretDialog from './EdiSecretDialog';

interface EdiConnectionFormProps {
  partner: EdiPartner;
  isActionLoading: boolean;
  onSave: (form: Record<string, any>) => Promise<{ ok: boolean; error?: string }>;
  onTestConnection: () => Promise<{ ok: boolean; code?: string }>;
  onSaveSecret: (kind: 'password' | 'private_key', value: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteSecret: () => Promise<{ ok: boolean; error?: string }>;
}

export default function EdiConnectionForm({
  partner, isActionLoading, onSave, onTestConnection, onSaveSecret, onDeleteSecret,
}: EdiConnectionFormProps) {
  const { t } = useLanguage();
  const [form, setForm] = useState<Record<string, any>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [secretDialogOpen, setSecretDialogOpen] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    setForm({
      transport: partner.transport,
      sender_id: partner.sender_id || '',
      receiver_id: partner.receiver_id || '',
      format: partner.format || 'X12_004010',
      require_lot: Boolean(partner.require_lot),
      default_branch_uid: partner.default_branch_uid || '',
      sftp: {
        host: partner.sftp?.host || '',
        port: partner.sftp?.port || 22,
        user: partner.sftp?.user || '',
        path_in: partner.sftp?.path_in || '',
        path_out: partner.sftp?.path_out || '',
        host_key_sha256: partner.sftp?.host_key_sha256 || '',
      },
    });
    setTestResult(lastTestLabel(partner.last_test));
  }, [partner]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateConnection(form);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setSaveSuccess(false);
    const res = await onSave(form);
    if (res.ok) {
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    try {
      const res = await onTestConnection();
      setTestResult(res.ok ? t('접속 성공') : ((res as any).message ? t((res as any).message) : ediMessageFor(res.code || '')));
    } finally {
      setIsTesting(false);
    }
  };

  const updateSftp = (k: string, v: any) => setForm({ ...form, sftp: { ...form.sftp, [k]: v } });

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('전송 방식')}</label>
          <div className="flex gap-4 mt-1.5 min-h-[44px] items-center">
            {(['SFTP', 'PORTAL', 'VAN'] as const).map((tr) => (
              <label key={tr} className="flex items-center gap-1.5 text-sm cursor-pointer">
                <input
                  type="radio" name="transport" checked={form.transport === tr}
                  onChange={() => setForm({ ...form, transport: tr })} className="w-4 h-4 text-indigo-600"
                />
                <span>{tr === 'PORTAL' ? t('포털 양식') : tr}</span>
              </label>
            ))}
          </div>
        </div>
        <div>
          <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('형식')}</label>
          <select
            value={form.format || 'X12_004010'} onChange={(e) => setForm({ ...form, format: e.target.value })}
            className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800"
          >
            <option value="X12_004010">{t('표준 X12 004010')}</option>
            <option value="CUSTOM">{t('사용자 정의')}</option>
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('우리 ID')}</label>
          <input
            type="text" value={form.sender_id || ''} onChange={(e) => setForm({ ...form, sender_id: e.target.value })}
            placeholder={t('15자 이내')} className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800"
          />
          {errors.sender_id && <p className="text-xs text-red-500 mt-1">{t('입력값이 올바르지 않습니다')}</p>}
        </div>
        <div>
          <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('거래처 ID')}</label>
          <input
            type="text" value={form.receiver_id || ''} onChange={(e) => setForm({ ...form, receiver_id: e.target.value })}
            placeholder={t('15자 이내')} className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800"
          />
          {errors.receiver_id && <p className="text-xs text-red-500 mt-1">{t('입력값이 올바르지 않습니다')}</p>}
        </div>
      </div>

      <div className="flex items-center gap-2 min-h-[44px]">
        <input
          type="checkbox" id="require_lot" checked={Boolean(form.require_lot)}
          onChange={(e) => setForm({ ...form, require_lot: e.target.checked })} className="w-4 h-4 text-indigo-600 rounded"
        />
        <label htmlFor="require_lot" className="text-sm font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
          {t('LOT 필수')}
        </label>
      </div>

      {form.transport === 'SFTP' && (
        <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/50 dark:bg-zinc-800/40 space-y-4">
          <h4 className="text-sm font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-indigo-600" />
            {t('SFTP')}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-zinc-600 dark:text-zinc-400">{t('호스트')}</label>
              <input type="text" value={form.sftp?.host || ''} onChange={(e) => updateSftp('host', e.target.value)} className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
            </div>
            <div>
              <label className="text-xs text-zinc-600 dark:text-zinc-400">{t('포트')}</label>
              <input type="number" value={form.sftp?.port || 22} onChange={(e) => updateSftp('port', Number(e.target.value))} className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
            </div>
            <div>
              <label className="text-xs text-zinc-600 dark:text-zinc-400">{t('계정')}</label>
              <input type="text" value={form.sftp?.user || ''} onChange={(e) => updateSftp('user', e.target.value)} className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-zinc-600 dark:text-zinc-400">{t('받는 폴더')}</label>
              <input type="text" value={form.sftp?.path_in || ''} onChange={(e) => updateSftp('path_in', e.target.value)} className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
            </div>
            <div>
              <label className="text-xs text-zinc-600 dark:text-zinc-400">{t('보내는 폴더')}</label>
              <input type="text" value={form.sftp?.path_out || ''} onChange={(e) => updateSftp('path_out', e.target.value)} className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
            </div>
          </div>
          <div>
            <label className="text-xs text-zinc-600 dark:text-zinc-400">{t('서버 지문(SHA256)')}</label>
            <input type="text" value={form.sftp?.host_key_sha256 || ''} onChange={(e) => updateSftp('host_key_sha256', e.target.value)} placeholder="SHA256:..." className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white dark:bg-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-700">
            <div className="flex items-center gap-2">
              <Key className="w-4 h-4 text-zinc-500" />
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">{t('접속 비밀값')}:</span>
              <span className="text-xs text-zinc-500">{(partner.has_secret || (partner as any).credential_set) ? t('설정됨') : t('없음')}</span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setSecretDialogOpen(true)} className="px-3 py-1.5 min-h-[44px] text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700">
                {(partner.has_secret || (partner as any).credential_set) ? t('바꾸기') : t('비밀값 입력')}
              </button>
              {(partner.has_secret || (partner as any).credential_set) && (
                <button type="button" onClick={onDeleteSecret} className="px-3 py-1.5 min-h-[44px] text-xs font-medium rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30">
                  {t('지우기')}
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button type="button" disabled={isTesting || isActionLoading} onClick={handleTest} className="px-4 py-2 min-h-[44px] text-xs font-medium rounded-lg bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 disabled:opacity-50">
              {isTesting ? t('연결 시험 중…(최대 15초)') : t('접속 시험')}
            </button>
            {testResult && <span className="text-xs text-zinc-600 dark:text-zinc-400">{testResult}</span>}
          </div>
        </div>
      )}

      <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-700">
        {saveSuccess && <span className="text-xs text-emerald-600 flex items-center gap-1"><Check className="w-3.5 h-3.5" />{t('저장')}</span>}
        <button type="submit" disabled={isActionLoading} className="px-6 py-2.5 min-h-[44px] text-sm font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50">{t('저장')}</button>
      </div>

      <EdiSecretDialog isOpen={secretDialogOpen} onClose={() => setSecretDialogOpen(false)} onSave={onSaveSecret} />
    </form>
  );
}
