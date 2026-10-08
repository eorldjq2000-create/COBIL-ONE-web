'use client';

import React, { useState } from 'react';
import { Download, FileSpreadsheet, Printer, Settings, Check } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { HrFilingProfile } from '@/lib/hr/insurance/filingColumns';

interface FilingDownloadProps {
  profile: HrFilingProfile | null;
  onExportCsv: () => Promise<void>;
  onExportExcel: () => Promise<void>;
  onPrint: () => void;
  onSaveProfile: (profile: HrFilingProfile) => Promise<void>;
  disabled?: boolean;
}

export default function FilingDownload({
  profile,
  onExportCsv,
  onExportExcel,
  onPrint,
  onSaveProfile,
  disabled = false,
}: FilingDownloadProps) {
  const { t } = useLanguage();
  const [showProfileEdit, setShowProfileEdit] = useState(false);
  const [bizNo, setBizNo] = useState(profile?.business_reg_no || '');
  const [siteNo, setSiteNo] = useState(profile?.insurance_site_no || '');
  const [employer, setEmployer] = useState(profile?.employer_name || '');
  const [companyName, setCompanyName] = useState(profile?.company_name || '');
  const [saving, setSaving] = useState(false);

  const isProfileComplete = Boolean(
    profile?.business_reg_no?.trim() &&
    profile?.insurance_site_no?.trim() &&
    profile?.employer_name?.trim()
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveProfile({
        business_reg_no: bizNo.trim(),
        insurance_site_no: siteNo.trim(),
        employer_name: employer.trim(),
        company_name: companyName.trim() || undefined,
      });
      setShowProfileEdit(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
              {t('신고 서식 다운로드 및 인쇄')}
            </span>
            {!isProfileComplete && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500 font-bold border border-amber-500/20">
                {t('사업장 정보 입력 필요')}
              </span>
            )}
          </div>
          <p className="text-[11px] text-neutral-400">
            {t('표준 취득·상실 서식(CSV/XLSX) 및 세무 서식 인쇄를 지원합니다.')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowProfileEdit(!showProfileEdit)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>{showProfileEdit ? t('접기') : t('사업장 정보 설정')}</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onExportCsv}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('CSV 다운로드')}</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onExportExcel}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{t('엑셀 다운로드')}</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onPrint}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('신고 서식 인쇄')}</span>
          </button>
        </div>
      </div>

      {showProfileEdit && (
        <form onSubmit={handleSave} className="pt-3 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-neutral-400 mb-1">{t('사업자등록번호')}</label>
            <input
              type="text"
              required
              value={bizNo}
              onChange={(e) => setBizNo(e.target.value)}
              placeholder={t('000-00-00000')}
              className="w-full p-2 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 outline-none"
            />
          </div>
          <div>
            <label className="block text-neutral-400 mb-1">{t('사업장관리번호')}</label>
            <input
              type="text"
              required
              value={siteNo}
              onChange={(e) => setSiteNo(e.target.value)}
              placeholder={t('사업장관리번호')}
              className="w-full p-2 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 outline-none"
            />
          </div>
          <div>
            <label className="block text-neutral-400 mb-1">{t('대표자명')}</label>
            <input
              type="text"
              required
              value={employer}
              onChange={(e) => setEmployer(e.target.value)}
              placeholder={t('대표자명')}
              className="w-full p-2 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 outline-none"
            />
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-neutral-400 mb-1">{t('상호(회사명)')}</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder={t('상호')}
                className="w-full p-2 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t('저장')}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
