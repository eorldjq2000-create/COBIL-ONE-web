'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Plus, Trash2, Check, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Mutate } from '@/lib/v2/client';
import { ediMessageFor, type EdiPartner } from './ediPartner.logic';
import {
  validateCarrierMap,
  buildCarrierPatch,
  type CarrierMapEntry,
} from './ediMappingForm.logic';

interface EdiCarrierMapTabProps {
  partner: EdiPartner;
  canEdit: boolean;
  onSave?: (form: Record<string, any>) => Promise<{ ok: boolean; error?: string }>;
  isActionLoading?: boolean;
}

export default function EdiCarrierMapTab({
  partner,
  canEdit,
  onSave,
  isActionLoading = false,
}: EdiCarrierMapTabProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [entries, setEntries] = useState<CarrierMapEntry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  const companyId = (appUser as any)?.company_id || (appUser as any)?.companyId || (appUser as any)?.company_code || '';

  useEffect(() => {
    const rawMap = partner.carrier_map || {};
    const list = Object.entries(rawMap).map(([key, value]) => ({ key, value: String(value) }));
    setEntries(list);
    setErrorMsg(null);
  }, [partner]);

  const handleAdd = () => {
    if (entries.length >= 50) {
      setErrorMsg(t('운송사 코드는 최대 50개까지 등록할 수 있습니다'));
      return;
    }
    setEntries([...entries, { key: '', value: '' }]);
  };

  const handleRemove = (index: number) => {
    setEntries(entries.filter((_, i) => i !== index));
  };

  const handleChange = (index: number, field: 'key' | 'value', val: string) => {
    const copy = [...entries];
    copy[index] = { ...copy[index], [field]: val };
    setEntries(copy);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaveSuccess(false);

    const validation = validateCarrierMap(entries);
    if (!validation.valid) {
      setErrorMsg(validation.error || t('입력값이 올바르지 않습니다'));
      return;
    }

    const patch = buildCarrierPatch(partner, entries);
    const partnerId = partner.partner_id || (partner as any).id;
    const rowVersion = (partner as any).row_version ?? partner.rev ?? 1;

    setIsSubmitting(true);
    try {
      const path = `/api/v2/r/edi-partners/${encodeURIComponent(partnerId)}`;
      const method = 'PATCH';
      const body = JSON.stringify({ row_version: rowVersion, carrier_map: patch.carrier_map });
      const sig = JSON.stringify([method, path, body]);
      if (!idemRef.current || idemRef.current.sig !== sig) {
        idemRef.current = { sig, key: crypto.randomUUID() };
      }
      await v2Mutate(path, {
        method,
        companyId,
        headers: { 'Idempotency-Key': idemRef.current.key },
        body,
      });
      idemRef.current = null;

      if (onSave) await onSave(patch);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setErrorMsg(ediMessageFor(err?.code || err?.message || 'INTERNAL_ERROR'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">{t('운송사 코드')}</h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {t('우리 운송사 코드를 거래처 표준 코드로 변환합니다 (최대 50개)')}
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={handleAdd}
            disabled={entries.length >= 50 || isActionLoading || isSubmitting}
            className="flex items-center gap-1.5 px-3 py-2 min-h-[44px] text-xs font-semibold rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />{t('행 추가')}
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 text-xs rounded-lg bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {entries.length === 0 ? (
        <div className="text-center py-8 text-xs text-zinc-400">{t('등록된 운송사 코드가 없습니다')}</div>
      ) : (
        <div className="space-y-3">
          {entries.map((entry, idx) => (
            <div key={idx} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 bg-zinc-50/50 dark:bg-zinc-800/40 rounded-xl border border-zinc-200 dark:border-zinc-800">
              <div className="flex-1">
                <input
                  type="text"
                  disabled={!canEdit || isActionLoading || isSubmitting}
                  value={entry.key}
                  onChange={(e) => handleChange(idx, 'key', e.target.value)}
                  placeholder={t('우리 운송사 코드 (예: CJ)')}
                  className="w-full px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 font-mono disabled:opacity-60"
                />
              </div>
              <span className="hidden sm:inline text-zinc-400 font-bold">→</span>
              <div className="flex-1">
                <input
                  type="text"
                  disabled={!canEdit || isActionLoading || isSubmitting}
                  value={entry.value}
                  onChange={(e) => handleChange(idx, 'value', e.target.value)}
                  placeholder={t('거래처 코드 (예: 04)')}
                  className="w-full px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 font-mono disabled:opacity-60"
                />
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => handleRemove(idx)}
                  disabled={isActionLoading || isSubmitting}
                  className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {canEdit && (
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
          {saveSuccess && (
            <span className="text-xs text-emerald-600 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />{t('저장되었습니다')}
            </span>
          )}
          <button
            type="submit"
            disabled={isActionLoading || isSubmitting}
            className="px-6 py-2.5 min-h-[44px] text-sm font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
          >
            {isSubmitting ? t('저장 중…') : t('저장')}
          </button>
        </div>
      )}
    </form>
  );
}
