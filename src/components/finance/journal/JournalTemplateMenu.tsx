"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Bookmark, FolderOpen, Trash2, X, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import ModalPortal from '@/components/common/ModalPortal';
import { useConfirm } from '@/components/common/confirm/useConfirm';

export interface TemplateLine {
  account_code: string;
  account_name?: string;
  side: 'debit' | 'credit';
  memo?: string;
}

export interface JournalTemplateItem {
  id: string;
  name: string;
  description?: string;
  lines: TemplateLine[];
}

interface JournalTemplateMenuProps {
  onApplyTemplate: (template: JournalTemplateItem) => void;
  currentLines: TemplateLine[];
}

const menuBtnCls = [
  "flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700",
  "dark:text-gray-200 bg-gray-100 hover:bg-gray-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg transition",
].join(" ");
const inputCls =
  "w-full px-3 py-2 text-xs bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg text-gray-900 dark:text-white";
const cancelBtnCls =
  "px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-neutral-800 rounded-lg";
const submitBtnCls =
  "px-4 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg disabled:opacity-50";

export function JournalTemplateMenu({ onApplyTemplate, currentLines }: JournalTemplateMenuProps) {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const [dialogMode, setDialogMode] = useState<'list' | 'save' | null>(null);
  const [templates, setTemplates] = useState<JournalTemplateItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveDesc, setSaveDesc] = useState('');

  const fetchTemplates = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/finance/journal/templates');
      if (res.ok) setTemplates((await res.json()).templates || []);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (dialogMode === 'list') fetchTemplates();
  }, [dialogMode]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = saveName.trim();
    if (!trimmed) return toast.error(t('템플릿 이름을 입력해주세요.'));
    setIsSaving(true);
    try {
      const res = await fetch('/api/finance/journal/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed, description: saveDesc.trim(), lines: currentLines }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '저장 실패');
      toast.success(t('템플릿이 저장되었습니다.'));
      setDialogMode(null);
      setSaveName('');
      setSaveDesc('');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : '저장에 실패했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  const onApply = (tmpl: JournalTemplateItem) => {
    onApplyTemplate(tmpl);
    setDialogMode(null);
    toast.success(t('템플릿을 적용했습니다. 금액을 입력해 주세요.'));
  };

  const handleDelete = async (id: string, name: string) => {
    if (!(await confirm({ message: t('템플릿을 삭제하시겠습니까?'), danger: true }))) return;
    try {
      const res = await fetch(`/api/finance/journal/templates?id=${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('삭제 실패');
      setTemplates((prev) => prev.filter((tmpl) => tmpl.id !== id));
      toast.success(t('삭제되었습니다.'));
    } catch {
      toast.error(t('삭제 중 오류가 발생했습니다.'));
    }
  };

  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => setDialogMode('list')} className={menuBtnCls}>
        <FolderOpen className="w-3.5 h-3.5 text-blue-600" />
        <span>{t('템플릿 불러오기')}</span>
      </button>

      <button type="button" onClick={() => setDialogMode('save')} className={menuBtnCls}>
        <Bookmark className="w-3.5 h-3.5 text-indigo-600" />
        <span>{t('템플릿 저장')}</span>
      </button>

      {dialogMode && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-md w-full p-5 space-y-4 border border-gray-200 dark:border-neutral-800 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-neutral-800">
              <h3 className="font-bold text-sm text-gray-900 dark:text-white flex items-center gap-2">
                {dialogMode === 'list' ? <FolderOpen className="w-4 h-4 text-blue-600" /> : <Bookmark className="w-4 h-4 text-indigo-600" />}
                {dialogMode === 'list' ? t('분개 템플릿 불러오기') : t('현재 전표를 템플릿으로 저장')}
              </h3>
              <button type="button" onClick={() => setDialogMode(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            {dialogMode === 'list' ? (
              <div className="max-h-72 overflow-y-auto space-y-2">
                {isLoading ? (
                  <div className="p-8 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />{t('불러오는 중...')}
                  </div>
                ) : templates.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">{t('저장된 템플릿이 없습니다.')}</div>
                ) : (
                  templates.map((tmpl) => (
                    <div key={tmpl.id} className="p-3 rounded-xl border border-gray-200 dark:border-neutral-800 flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-xs text-gray-900 dark:text-white truncate">{tmpl.name}</div>
                        {tmpl.description && <div className="text-[11px] text-gray-500 truncate">{tmpl.description}</div>}
                        <div className="text-[10px] text-gray-400 mt-1">
                          {tmpl.lines.map((l) => `${l.side === 'debit' ? t('차') : t('대')}: ${l.account_code}`).join(' | ')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button type="button" onClick={() => onApply(tmpl)}
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg">
                          {t('적용')}
                        </button>
                        <button type="button" onClick={() => handleDelete(tmpl.id, tmpl.name)} className="p-1 text-gray-400 hover:text-red-600 rounded">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <form onSubmit={handleSave} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">{t('템플릿 이름 (1~40자)')}</label>
                  <input type="text" required maxLength={40} value={saveName}
                    onChange={(e) => setSaveName(e.target.value)} placeholder={t('예: 정기 임대료')} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">{t('설명 (선택)')}</label>
                  <input type="text" maxLength={100} value={saveDesc}
                    onChange={(e) => setSaveDesc(e.target.value)} placeholder={t('활용 목적 입력')} className={inputCls} />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-neutral-800">
                  <button type="button" onClick={() => setDialogMode(null)} className={cancelBtnCls}>
                    {t('취소')}
                  </button>
                  <button type="submit" disabled={isSaving} className={submitBtnCls}>
                    {isSaving ? t('저장 중...') : t('저장하기')}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </ModalPortal>
    )}
    </div>
  );
}
