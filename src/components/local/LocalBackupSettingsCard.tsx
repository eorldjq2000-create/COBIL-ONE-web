'use client';

import React, { useEffect, useState } from 'react';
import { HardDrive, Save } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiFetch } from '@/lib/apiClient';
import type { BackupTargetType } from '@/server/backup/localBackupConfig';

const BACKUP_TARGET_TYPES: readonly BackupTargetType[] = ['LOCAL_DIR', 'EXTERNAL_DRIVE', 'NAS', 'GOOGLE_DRIVE'];

interface BackupSettingsForm {
  target_type: BackupTargetType;
  directory_path: string;
  google_drive_folder_id: string;
  schedule_time: string;
  retention_days: number;
  enabled: boolean;
}

const DEFAULT_FORM: BackupSettingsForm = {
  target_type: 'LOCAL_DIR',
  directory_path: '',
  google_drive_folder_id: '',
  schedule_time: '03:00',
  retention_days: 30,
  enabled: false,
};

export default function LocalBackupSettingsCard() {
  const { t } = useLanguage();
  const [form, setForm] = useState<BackupSettingsForm>(DEFAULT_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch('/api/v2/operations/backups/settings');
        if (!res.ok) return;
        const data = (await res.json()) as { settings?: Partial<BackupSettingsForm> & { directory_path?: string | null; google_drive_folder_id?: string | null } };
        if (active && data.settings) {
          setForm({
            target_type: data.settings.target_type ?? 'LOCAL_DIR',
            directory_path: data.settings.directory_path ?? '',
            google_drive_folder_id: data.settings.google_drive_folder_id ?? '',
            schedule_time: data.settings.schedule_time ?? '03:00',
            retention_days: data.settings.retention_days ?? 30,
            enabled: Boolean(data.settings.enabled),
          });
        }
      } catch {
        if (active) toast.error(t('local.backup.loadFailed'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [t]);

  const targetLabel = (type: BackupTargetType): string => {
    if (type === 'LOCAL_DIR') return t('local.backup.targetLocalDir');
    if (type === 'EXTERNAL_DRIVE') return t('local.backup.targetExternalDrive');
    if (type === 'NAS') return t('local.backup.targetNas');
    return t('local.backup.targetGoogleDrive');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const isDrive = form.target_type === 'GOOGLE_DRIVE';
      const res = await apiFetch('/api/v2/operations/backups/settings', {
        method: 'PUT',
        body: JSON.stringify({
          target_type: form.target_type,
          directory_path: isDrive ? null : form.directory_path.trim() || null,
          google_drive_folder_id: isDrive ? form.google_drive_folder_id.trim() || null : null,
          schedule_time: form.schedule_time,
          retention_days: Math.max(1, Math.min(3650, Number(form.retention_days) || 30)),
          enabled: form.enabled,
        }),
      });
      if (!res.ok) return void toast.error(t('local.backup.saveFailed'));
      toast.success(t('local.backup.saveSuccess'));
    } catch {
      toast.error(t('local.backup.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100';
  const labelCls = 'block text-xs font-medium text-neutral-700 dark:text-neutral-300';

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-blue-50 p-2.5 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
          <HardDrive className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{t('local.backup.title')}</h2>
          <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">{t('local.backup.desc')}</p>
        </div>
      </div>

      {loading ? (
        <p className="mt-4 text-xs text-neutral-500">{t('local.backup.loading')}</p>
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4">
          <label className="flex items-center gap-2 text-sm font-medium text-neutral-800 dark:text-neutral-200">
            <input type="checkbox" checked={form.enabled} onChange={(e) => setForm((p) => ({ ...p, enabled: e.target.checked }))} className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500" />
            {t('local.backup.enabledLabel')}
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="backup-target-type" className={labelCls}>{t('local.backup.targetTypeLabel')}</label>
              <select id="backup-target-type" value={form.target_type} onChange={(e) => setForm((p) => ({ ...p, target_type: e.target.value as BackupTargetType }))} className={inputCls}>
                {BACKUP_TARGET_TYPES.map((type) => <option key={type} value={type}>{targetLabel(type)}</option>)}
              </select>
            </div>
            {form.target_type === 'GOOGLE_DRIVE' ? (
              <div>
                <label htmlFor="backup-drive-id" className={labelCls}>{t('local.backup.driveFolderLabel')}</label>
                <input id="backup-drive-id" type="text" value={form.google_drive_folder_id} onChange={(e) => setForm((p) => ({ ...p, google_drive_folder_id: e.target.value }))} placeholder={t('local.backup.driveFolderPlaceholder')} className={inputCls} />
              </div>
            ) : (
              <div>
                <label htmlFor="backup-dir-path" className={labelCls}>{t('local.backup.pathLabel')}</label>
                <input id="backup-dir-path" type="text" value={form.directory_path} onChange={(e) => setForm((p) => ({ ...p, directory_path: e.target.value }))} placeholder={t('local.backup.pathPlaceholder')} className={inputCls} />
              </div>
            )}
            <div>
              <label htmlFor="backup-schedule-time" className={labelCls}>{t('local.backup.scheduleTimeLabel')}</label>
              <input id="backup-schedule-time" type="time" value={form.schedule_time} onChange={(e) => setForm((p) => ({ ...p, schedule_time: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label htmlFor="backup-retention-days" className={labelCls}>{t('local.backup.retentionDaysLabel')}</label>
              <input id="backup-retention-days" type="number" min={1} max={3650} value={form.retention_days} onChange={(e) => setForm((p) => ({ ...p, retention_days: Number(e.target.value) }))} className={inputCls} />
            </div>
          </div>

          <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60">
            <Save className="h-4 w-4" />
            {saving ? t('local.backup.saving') : t('local.backup.saveBtn')}
          </button>
        </form>
      )}
    </section>
  );
}
