"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { Settings as SettingsIcon, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/common/confirm/useConfirm';

import { FormItem, DEFAULT_FORMS } from './form-manage/types';
import { ApprovalFormCard } from './form-manage/ApprovalFormCard';
import { ApprovalFormPreviewModal } from './form-manage/ApprovalFormPreviewModal';
import { ApprovalFormCreateModal } from './form-manage/ApprovalFormCreateModal';
import { ApprovalFormEditLineModal } from './form-manage/ApprovalFormEditLineModal';
import { v2AuthFetch } from '@/lib/v2/authFetch';

export default function ApprovalFormManage() {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const { appUser } = useAuth();

  const [forms, setForms] = useState<FormItem[]>(DEFAULT_FORMS);
  const [_loading, setLoading] = useState(false);
  const [previewForm, setPreviewForm] = useState<FormItem | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditLineModal, setShowEditLineModal] = useState<FormItem | null>(null);

  // v2 API 조회 (approval-definitions)
  const fetchForms = useCallback(async () => {
    if (!appUser?.company_code) return;
    setLoading(true);

    try {
      const res = await v2AuthFetch('/api/v2/r/approval-definitions', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-company-id': appUser.company_code,
        },
      });

      if (!res.ok) {
        throw new Error(t('결재 양식 조회 실패'));
      }

      const data = await res.json();
      const rows: any[] = data.rows || [];

      if (rows.length > 0) {
        const dbForms: FormItem[] = rows.map((row) => {
          const defaultMatch = DEFAULT_FORMS.find(
            (df) => df.id === row.code?.toLowerCase() || df.doc_type === row.document_type
          );
          return {
            id: row.id,
            title: row.code || defaultMatch?.title || row.document_type,
            doc_type: row.document_type,
            desc: defaultMatch?.desc || `${row.document_type} 기본 결재 양식 (v${row.version_no})`,
            is_active: row.status !== 'CANCELLED',
            default_approval_line: defaultMatch?.default_approval_line || [],
            ...(row as any),
          };
        });
        setForms(dbForms);
      } else {
        setForms(DEFAULT_FORMS);
      }
    } catch (err) {
      console.error(err);
      setForms(DEFAULT_FORMS);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code, t]);

  useEffect(() => {
    fetchForms();
  }, [fetchForms]);

  // v2 삭제 핸들러 (cancel)
  const handleDeleteForm = async (formId: string) => {
    if (!(await confirm({ message: t('이 결재 양식을 삭제하시겠습니까?'), danger: true }))) return;

    try {
      const res = await v2AuthFetch(`/api/v2/r/approval-definitions/${encodeURIComponent(formId)}/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-company-id': appUser?.company_code || '',
        },
        body: JSON.stringify({ reason: '결재 양식 삭제' }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error?.message || t('삭제 실패'));

      toast.success(t('양식이 삭제되었습니다.'));
      await fetchForms();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || t('삭제 실패'));
    }
  };

  return (
    <div className="flex-1 min-w-0 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm flex flex-col h-fit">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            <SettingsIcon className="w-5 h-5 text-indigo-500" />
            {t('결재 양식 템플릿 관리')}
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            {t('회사에서 사용할 결재 양식을 켜고 끄거나 기본 결재선을 지정합니다.')}
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" /> {t('새 양식 만들기')}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {forms.map((form) => (
          <ApprovalFormCard
            key={form.id}
            form={form}
            onPreview={setPreviewForm}
            onEditLine={setShowEditLineModal}
            onDelete={handleDeleteForm}
          />
        ))}
      </div>

      {/* 미리보기 모달 */}
      <ApprovalFormPreviewModal
        previewForm={previewForm}
        onClose={() => setPreviewForm(null)}
      />

      {/* 새 양식 추가 모달 */}
      <ApprovalFormCreateModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSuccess={fetchForms}
      />

      {/* 결재선 편집 모달 */}
      <ApprovalFormEditLineModal
        form={showEditLineModal}
        onClose={() => setShowEditLineModal(null)}
        onSuccess={fetchForms}
      />
    </div>
  );
}
