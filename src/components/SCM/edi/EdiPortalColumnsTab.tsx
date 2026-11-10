'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ArrowUp, ArrowDown, Plus, Trash2, RotateCcw, Check, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Mutate } from '@/lib/v2/client';
import { DEFAULT_EDI_MAPPING, type PortalColumn } from '@/lib/scm/edi/ediMapping';
import { ediMessageFor, type EdiPartner } from './ediPartner.logic';
import {
  PORTAL_SOURCES, moveColumn, addColumn, removeColumn, validatePortalColumns, buildMappingPatch,
} from './ediMappingForm.logic';

interface EdiPortalColumnsTabProps {
  partner: EdiPartner;
  canEdit: boolean;
  onSave?: (form: Record<string, any>) => Promise<{ ok: boolean; error?: string }>;
  isActionLoading?: boolean;
}

export default function EdiPortalColumnsTab({
  partner, canEdit, onSave, isActionLoading = false,
}: EdiPortalColumnsTabProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [cols, setCols] = useState<PortalColumn[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);
  const companyId = (appUser as any)?.company_id || (appUser as any)?.companyId || (appUser as any)?.company_code || '';

  useEffect(() => {
    const custom = (partner.mapping as any)?.portal_columns;
    setCols(Array.isArray(custom) && custom.length > 0 ? custom : [...DEFAULT_EDI_MAPPING.portal_columns]);
    setErrorMsg(null);
  }, [partner]);

  const handleAdd = () => {
    if (cols.length >= 30) { setErrorMsg(t('포털 양식 칸은 최대 30개까지 설정할 수 있습니다')); return; }
    setCols(addColumn(cols));
  };

  const updateCol = (idx: number, field: 'header' | 'source', val: string) => {
    const copy = [...cols];
    copy[idx] = { ...copy[idx], [field]: val };
    setCols(copy);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaveSuccess(false);

    const validation = validatePortalColumns(cols);
    if (!validation.valid) { setErrorMsg(validation.error || t('입력값이 올바르지 않습니다')); return; }

    const patch = buildMappingPatch(partner, cols);
    const partnerId = partner.partner_id || (partner as any).id;
    const rowVersion = (partner as any).row_version ?? partner.rev ?? 1;

    setIsSubmitting(true);
    try {
      const path = `/api/v2/r/edi-partners/${encodeURIComponent(partnerId)}`;
      const method = 'PATCH';
      const body = JSON.stringify({ row_version: rowVersion, mapping: patch.mapping });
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
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">{t('포털 양식')}</h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {t('포털 다운로드 시 생성될 엑셀의 열 순서와 데이터 원천을 설정합니다 (1~30칸)')}
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => { setCols([...DEFAULT_EDI_MAPPING.portal_columns]); setErrorMsg(null); }}
              disabled={isActionLoading || isSubmitting}
              className="flex items-center gap-1.5 px-3 py-2 min-h-[44px] text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 disabled:opacity-50">
              <RotateCcw className="w-3.5 h-3.5" />{t('기본 양식으로 되돌리기')}
            </button>
            <button type="button" onClick={handleAdd} disabled={cols.length >= 30 || isActionLoading || isSubmitting}
              className="flex items-center gap-1.5 px-3 py-2 min-h-[44px] text-xs font-semibold rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 disabled:opacity-50">
              <Plus className="w-3.5 h-3.5" />{t('칸 추가')}
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 text-xs rounded-lg bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="space-y-3">
        {cols.map((col, idx) => (
          <div key={idx} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 bg-zinc-50/50 dark:bg-zinc-800/40 rounded-xl border border-zinc-200 dark:border-zinc-800">
            <span className="text-xs font-bold font-mono text-zinc-400 w-6 text-center">{idx + 1}</span>
            <div className="flex-1">
              <input type="text" disabled={!canEdit || isActionLoading || isSubmitting} value={col.header}
                onChange={(e) => updateCol(idx, 'header', e.target.value)} placeholder={t('머리글 입력')}
                className="w-full px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 disabled:opacity-60" />
            </div>
            <span className="hidden sm:inline text-zinc-400 font-bold">←</span>
            <div className="flex-1">
              <select disabled={!canEdit || isActionLoading || isSubmitting} value={col.source}
                onChange={(e) => updateCol(idx, 'source', e.target.value)}
                className="w-full px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 disabled:opacity-60">
                {PORTAL_SOURCES.map((s) => (<option key={s.source} value={s.source}>{s.label} ({s.source})</option>))}
              </select>
            </div>
            {canEdit && (
              <div className="flex items-center justify-end gap-1">
                <button type="button" disabled={idx === 0 || isActionLoading || isSubmitting} onClick={() => setCols(moveColumn(cols, idx, 'UP'))}
                  className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 disabled:opacity-30">
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button type="button" disabled={idx === cols.length - 1 || isActionLoading || isSubmitting} onClick={() => setCols(moveColumn(cols, idx, 'DOWN'))}
                  className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 disabled:opacity-30">
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => setCols(removeColumn(cols, idx))} disabled={cols.length <= 1 || isActionLoading || isSubmitting}
                  className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-30">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {canEdit && (
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
          {saveSuccess && (
            <span className="text-xs text-emerald-600 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />{t('저장되었습니다')}
            </span>
          )}
          <button type="submit" disabled={isActionLoading || isSubmitting}
            className="px-6 py-2.5 min-h-[44px] text-sm font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50">
            {isSubmitting ? t('저장 중…') : t('저장')}
          </button>
        </div>
      )}
    </form>
  );
}
