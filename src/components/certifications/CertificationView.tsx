"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { Award, Bell } from 'lucide-react';
import { toast } from 'sonner';
import { v2List, v2Mutate } from '@/lib/v2/client';
import { CertificationList } from './CertificationList';
import { CertificationModal } from './CertificationModal';
import { CertificationDetailModal } from './CertificationDetailModal';
import type { CertificationWithUrgency } from './types';

export default function CertificationView() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || 'COMP-A';
  const [certifications, setCertifications] = useState<CertificationWithUrgency[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<CertificationWithUrgency | null>(null);
  const [detailTarget, setDetailTarget] = useState<CertificationWithUrgency | null>(null);
  const [scanningReminders, setScanningReminders] = useState(false);
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);

  const fetchCertifications = useCallback(async () => {
    setLoading(true);
    try {
      const data = await v2List<any>('quality-certificates', {}, { companyId });
      const rows: CertificationWithUrgency[] = (data.rows || []).map((r: any) => ({
        id: r.id || r.certificate_no,
        company_code: r.company_id || companyId,
        branch_uid: r.branch_id || null,
        cert_no: r.certificate_no,
        name: r.certificate_no,
        type: 'ISO 9001',
        body: r.source_type || 'QMS',
        issued: r.issued_on || '',
        expires: r.expires_on || r.issued_on || '',
        status: (r.status as any) || 'ACTIVE',
        surveillance_dates: [],
        doc_ids: [],
        ncr_ids: [],
        cost_won: 0,
        notes: '',
        row_version: r.row_version ?? 1,
        created_at: r.created_at || '',
        created_by: 'system',
        updated_at: r.created_at || '',
        updated_by: 'system',
      }));
      setCertifications(rows);
    } catch {
      setCertifications([]);
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    fetchCertifications();
  }, [fetchCertifications]);

  const handleDelete = async (cert: CertificationWithUrgency) => {
    const ok = window.confirm(`${cert.name} ${t('인증을 폐기/삭제하시겠습니까?')}`);
    if (!ok) return;

    try {
      await v2Mutate(`/api/v2/r/quality-certificates/${cert.id}/cancel`, {
        method: 'POST',
        companyId,
        body: JSON.stringify({ reason: '사용자 폐기/삭제' }),
      }).catch(async () => {
        await v2Mutate(`/api/v2/r/quality-certificates/${cert.id}`, { method: 'DELETE', companyId });
      });
      fetchCertifications();
    } catch {
      // 삭제 실패
    }
  };

  const handleScanReminders = () => {
    setScanningReminders(true);
    const notice = t('기한 알림 점검 기능은 v2 알림 서비스 연동 후 지원될 예정입니다. (준비 중)');
    setReminderNotice(notice);
    toast.info(notice);
    setScanningReminders(false);
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      {/* 타이틀 및 기한 알림 실행 바 */}
      <div className="flex items-center justify-between gap-4 flex-wrap pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <Award className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
              {t('품질 인증 대장')}
            </h1>
          </div>
          <p className="text-xs text-neutral-500 mt-1">
            {t('회사 인증(ISO 9001·14001, KC 등)의 유효기간, 사후심사 및 이력을 체계적으로 관리합니다.')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {reminderNotice && (
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              {reminderNotice}
            </span>
          )}
          <button
            type="button"
            onClick={handleScanReminders}
            disabled={scanningReminders}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 disabled:opacity-50"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>{scanningReminders ? t('알림 점검 중...') : t('기한 알림 수동 점검')}</span>
          </button>
        </div>
      </div>

      <CertificationList
        certifications={certifications}
        loading={loading}
        filterStatus={filterStatus}
        onFilterChange={setFilterStatus}
        search={search}
        onSearchChange={setSearch}
        onOpenCreate={() => setIsCreateOpen(true)}
        onSelectDetail={(c) => setDetailTarget(c)}
        onSelectEdit={(c) => setEditTarget(c)}
        onDelete={handleDelete}
      />

      <CertificationModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={fetchCertifications}
      />

      {editTarget && (
        <CertificationModal
          isOpen={true}
          onClose={() => setEditTarget(null)}
          onSuccess={fetchCertifications}
          initialData={editTarget}
        />
      )}

      {detailTarget && (
        <CertificationDetailModal
          isOpen={true}
          onClose={() => setDetailTarget(null)}
          cert={detailTarget}
          onRefresh={fetchCertifications}
        />
      )}
    </div>
  );
}
