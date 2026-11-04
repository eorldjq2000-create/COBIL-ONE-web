'use client';

import React, { useState } from 'react';
import { FolderPlus, X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { DocFolder, FolderAccessMode } from '@/lib/docs/docTypes';

interface DocNewFolderModalProps {
  folders: DocFolder[];
  defaultParentId?: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

export default function DocNewFolderModal({
  folders,
  defaultParentId,
  onClose,
  onSuccess,
}: DocNewFolderModalProps) {
  const { t } = useLanguage();
  const [parentId, setParentId] = useState<string>(defaultParentId || '');
  const [name, setName] = useState('');
  const [mode, setMode] = useState<FolderAccessMode>('ALL');
  const [departments, setDepartments] = useState('');
  const [uids, setUids] = useState('');
  const [managers, setManagers] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const eligibleParents = folders.filter((f) => f.depth < 3);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const deptList = departments.split(',').map((s) => s.trim()).filter(Boolean);
      const uidList = uids.split(',').map((s) => s.trim()).filter(Boolean);
      const mgrList = managers.split(',').map((s) => s.trim()).filter(Boolean);

      const res = await fetch('/api/docs/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          parent_id: parentId || null,
          access: {
            mode,
            departments: mode === 'LIST' ? deptList : undefined,
            uids: mode === 'LIST' ? uidList : undefined,
          },
          managers: mgrList,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.error === 'NAME_TAKEN') throw new Error(t('동일한 상위 폴더 내에 이미 같은 이름의 폴더가 있습니다.'));
        if (data.error === 'ACCESS_WIDER_THAN_PARENT') throw new Error(t('하위 폴더의 권한은 상위 폴더보다 넓게 설정할 수 없습니다.'));
        throw new Error(t('폴더 생성에 실패했습니다.'));
      }
      onSuccess();
    } catch {
      setErrorMsg(t('폴더 생성 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100 dark:border-neutral-800">
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-indigo-600" />
              {t('새 폴더')}
            </h3>
            <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
            {errorMsg && (
              <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-lg">{errorMsg}</div>
            )}
            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('상위 폴더')}</label>
              <select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
              >
                <option value="">{t('(최상위)')}</option>
                {eligibleParents.map((f) => (
                  <option key={f.id} value={f.id}>{`[L${f.depth}] ${f.name}`}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('이름')}</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">{t('열람 권한')}</label>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="accessMode" value="ALL" checked={mode === 'ALL'} onChange={() => setMode('ALL')} className="text-indigo-600 focus:ring-indigo-500" />
                  <span>{t('전 직원')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="accessMode" value="MANAGERS" checked={mode === 'MANAGERS'} onChange={() => setMode('MANAGERS')} className="text-indigo-600 focus:ring-indigo-500" />
                  <span>{t('팀장 이상')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="accessMode" value="LIST" checked={mode === 'LIST'} onChange={() => setMode('LIST')} className="text-indigo-600 focus:ring-indigo-500" />
                  <span>{t('지정 부서/사용자')}</span>
                </label>
              </div>
            </div>

            {mode === 'LIST' && (
              <div className="space-y-2 p-2.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg border border-neutral-200 dark:border-neutral-700">
                <div>
                  <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">{t('허용 부서')}</label>
                  <input
                    type="text"
                    value={departments}
                    onChange={(e) => setDepartments(e.target.value)}
                    placeholder={t('부서명 (쉼표로 구분)')}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">{t('허용 사용자')}</label>
                  <input
                    type="text"
                    value={uids}
                    onChange={(e) => setUids(e.target.value)}
                    placeholder={t('사용자 UID (쉼표로 구분)')}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('폴더 관리자')}</label>
              <input
                type="text"
                value={managers}
                onChange={(e) => setManagers(e.target.value)}
                placeholder={t('관리자 UID (쉼표로 구분)')}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-3 py-1.5 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={!name.trim() || isSubmitting}
                className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold rounded-lg shadow-xs transition"
              >
                {isSubmitting ? t('생성 중...') : t('만들기')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
