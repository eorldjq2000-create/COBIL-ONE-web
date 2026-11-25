'use client';

import React, { useRef, useState } from 'react';
import type { IWorkbookData } from '@univerjs/presets';
import { Download, FileSpreadsheet, FileText, Lock, ShieldCheck, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiFetch } from '@/lib/apiClient';
import DynamicUniverSheet from '@/components/spreadsheet/DynamicUniverSheet';
import { univerSnapshotToXlsxBuffer, xlsxBufferToUniverSnapshot } from '@/lib/spreadsheet/excelUniverBridge';
import { listExternalIntegrations, type ExternalIntegrationId } from '@/lib/local/externalIntegrations';
import LocalBackupSettingsCard from './LocalBackupSettingsCard';

type WorkspaceTab = 'hwp' | 'excel' | 'backup';

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function DocumentToolsWorkspace() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<WorkspaceTab>('hwp');
  const [markdown, setMarkdown] = useState('');
  const [preset, setPreset] = useState<'official' | 'report'>('official');
  const [hwpBusy, setHwpBusy] = useState(false);
  const [sheetSnapshot, setSheetSnapshot] = useState<Partial<IWorkbookData>>({ id: 'workbook-local', name: t('local.docs.excelSheetDefaultName') });
  const xlsxInputRef = useRef<HTMLInputElement | null>(null);
  const integrations = listExternalIntegrations();

  const integrationTitle = (id: ExternalIntegrationId): string => {
    if (id === 'ai_assistant') return t('local.integrations.ai_assistant');
    if (id === 'codef_hometax') return t('local.integrations.codef_hometax');
    if (id === 'codef_bank') return t('local.integrations.codef_bank');
    return t('local.integrations.popbill_tax_invoice');
  };

  const handleHwpUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setHwpBusy(true);
    try {
      const res = await apiFetch('/api/v2/documents/hwp/parse', { method: 'POST', body: JSON.stringify({ fileBase64: toBase64(await file.arrayBuffer()), filename: file.name }) });
      if (!res.ok) return void toast.error(t('local.docs.hwpParseFailed'));
      const data = (await res.json()) as { markdown?: string };
      setMarkdown(data.markdown ?? '');
      toast.success(t('local.docs.hwpParseSuccess'));
    } catch { toast.error(t('local.docs.hwpParseFailed')); } finally { setHwpBusy(false); }
  };

  const handleHwpExport = async () => {
    setHwpBusy(true);
    try {
      const res = await apiFetch('/api/v2/documents/hwp/export', { method: 'POST', body: JSON.stringify({ markdown: markdown.trim() || t('local.docs.hwpSampleTemplate'), preset, filename: 'document.hwpx' }) });
      if (!res.ok) return void toast.error(t('local.docs.hwpExportFailed'));
      downloadBlob(await res.blob(), 'document.hwpx');
      toast.success(t('local.docs.hwpExportSuccess'));
    } catch { toast.error(t('local.docs.hwpExportFailed')); } finally { setHwpBusy(false); }
  };

  const handleExcelImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setSheetSnapshot(await xlsxBufferToUniverSnapshot(await file.arrayBuffer(), { name: file.name.replace(/\.xlsx$/i, '') }));
      toast.success(t('local.docs.excelImportSuccess'));
    } catch { toast.error(t('local.docs.excelImportFailed')); }
  };

  const handleExcelExport = async () => {
    try {
      const buf = await univerSnapshotToXlsxBuffer(sheetSnapshot);
      downloadBlob(new Blob([new Uint8Array(buf)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${sheetSnapshot.name || 'workbook'}.xlsx`);
      toast.success(t('local.docs.excelExportSuccess'));
    } catch { toast.error(t('local.docs.excelExportFailed')); }
  };

  const tabs = [
    { id: 'hwp' as const, label: t('local.docs.tabHwp'), icon: FileText },
    { id: 'excel' as const, label: t('local.docs.tabExcel'), icon: FileSpreadsheet },
    { id: 'backup' as const, label: t('local.docs.tabBackup'), icon: ShieldCheck },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{t('local.docs.pageTitle')}</h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{t('local.docs.pageSubtitle')}</p>
      </div>
      <div role="tablist" className="flex flex-wrap gap-2 border-b border-neutral-200 pb-3 dark:border-neutral-800">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${tab === id ? 'bg-blue-600 text-white' : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'}`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      {tab === 'hwp' && (
        <section className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-neutral-300 px-3.5 py-2 text-sm font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800">
              <Upload className="h-4 w-4" />{hwpBusy ? t('local.docs.hwpParsing') : t('local.docs.hwpUploadLabel')}
              <input type="file" accept=".hwp,.hwpx" disabled={hwpBusy} onChange={(e) => void handleHwpUpload(e)} className="hidden" />
            </label>
            <select aria-label={t('local.docs.hwpPresetLabel')} value={preset} onChange={(e) => setPreset(e.target.value as 'official' | 'report')} className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950">
              <option value="official">{t('local.docs.hwpPresetOfficial')}</option>
              <option value="report">{t('local.docs.hwpPresetReport')}</option>
            </select>
            <button type="button" onClick={() => setMarkdown(t('local.docs.hwpSampleTemplate'))} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800">
              {t('local.docs.hwpLoadSampleBtn')}
            </button>
            <button type="button" disabled={hwpBusy} onClick={() => void handleHwpExport()} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              <Download className="h-4 w-4" />{t('local.docs.hwpExportBtn')}
            </button>
          </div>
          <div>
            <label htmlFor="hwp-markdown-preview" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">{t('local.docs.hwpEditorLabel')}</label>
            <textarea id="hwp-markdown-preview" rows={12} value={markdown} onChange={(e) => setMarkdown(e.target.value)} className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-neutral-50 p-3 font-mono text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100" />
          </div>
        </section>
      )}

      {tab === 'excel' && (
        <section className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => xlsxInputRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800">
              <Upload className="h-3.5 w-3.5" />{t('local.docs.excelImportBtn')}
            </button>
            <button type="button" onClick={() => void handleExcelExport()} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
              <Download className="h-3.5 w-3.5" />{t('local.docs.excelExportBtn')}
            </button>
            <input ref={xlsxInputRef} type="file" accept=".xlsx" onChange={(e) => void handleExcelImport(e)} className="hidden" aria-label={t('local.docs.excelImportBtn')} />
          </div>
          <div className="min-h-[520px] overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
            <DynamicUniverSheet initialSnapshot={sheetSnapshot} onSave={(s) => setSheetSnapshot(s)} onImportXlsx={(s) => setSheetSnapshot(s)} />
          </div>
        </section>
      )}

      {tab === 'backup' && (
        <div className="space-y-6">
          <LocalBackupSettingsCard />
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{t('local.integrations.sectionTitle')}</h2>
            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">{t('local.integrations.sectionDesc')}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {integrations.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-950">
                  <div>
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{integrationTitle(item.id)}</p>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">{item.provider}</p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neutral-200 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                    <Lock className="h-3 w-3" />{t('local.integrations.firstLaunchLocked')}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
