'use client';

import React from 'react';
import { FolderPlus, Link as LinkIcon, Plus, Search, Upload } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import DocFolderTree from './DocFolderTree';
import DocList from './DocList';
import DocQuotaBar from './DocQuotaBar';
import DocFeatureOffState from './DocFeatureOffState';
import DocModals from './DocModals';
import { useDocLibrary } from './useDocLibrary';

export default function DocLibraryMain() {
  const { t } = useLanguage();
  const {
    folders,
    documents,
    selectedFolderId,
    setSelectedFolderId,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    usage,
    isLoading,
    isFeatureOff,
    isStorageMissing,
    activeModal,
    setActiveModal,
    fetchFolders,
    fetchDocuments,
    fetchUsage,
    downloadDoc,
    toggleArchive,
    deleteDoc,
  } = useDocLibrary();

  if (isFeatureOff) return <DocFeatureOffState />;

  const selectedFolder = folders.find((f) => f.id === selectedFolderId);
  const canWrite = true;

  const handleModalSuccess = () => {
    setActiveModal(null);
    fetchFolders();
    fetchDocuments();
    fetchUsage();
  };

  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-xs">
        <div>
          <h1 className="text-xl font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
            {t('사내 문서함')}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            {t('사내 규정·계약서·양식 및 결재·무역 서류 중앙 보관')}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'NEW_FOLDER', parentId: selectedFolderId })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-200 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl transition"
          >
            <FolderPlus className="w-3.5 h-3.5 text-neutral-500" />
            {t('새 폴더')}
          </button>
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'LINK', folderId: selectedFolderId || folders[0]?.id || '' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 rounded-xl transition"
          >
            <LinkIcon className="w-3.5 h-3.5" />
            {t('문서 연결')}
          </button>
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'UPLOAD', defaultFolderId: selectedFolderId || undefined })}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs transition"
          >
            <Upload className="w-3.5 h-3.5" />
            {t('올리기')}
          </button>
        </div>
      </div>

      <DocQuotaBar usage={usage} isStorageMissing={isStorageMissing} />

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('제목·태그 검색 (2자 이상)')}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-xs text-neutral-900 dark:text-neutral-100"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3 py-1.5 text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-neutral-700 dark:text-neutral-300 shadow-xs"
          >
            <option value="ACTIVE">{t('사용 중')}</option>
            <option value="ARCHIVED">{t('보관됨')}</option>
            <option value="DELETED">{t('삭제됨')}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
        <div className="md:col-span-1 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3 shadow-xs h-fit space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">{t('폴더 탐색')}</span>
            <button
              type="button"
              onClick={() => setActiveModal({ type: 'NEW_FOLDER', parentId: selectedFolderId })}
              className="p-1 text-neutral-400 hover:text-neutral-600 rounded"
              title={t('폴더 추가')}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <DocFolderTree
            folders={folders}
            selectedFolderId={selectedFolderId}
            onSelectFolder={setSelectedFolderId}
          />
        </div>

        <div className="md:col-span-3 space-y-3">
          <div className="flex items-center justify-between text-xs px-1 text-neutral-500">
            <span>
              {selectedFolder ? `${t('폴더')}: ${selectedFolder.name}` : t('전체 문서')} ({documents.length})
            </span>
          </div>

          {isLoading ? (
            <div className="p-12 text-center text-xs text-neutral-400 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-neutral-900">
              {t('문서 목록을 불러오는 중...')}
            </div>
          ) : (
            <DocList
              documents={documents}
              canWrite={canWrite}
              onDownload={downloadDoc}
              onNewVersion={(doc) => setActiveModal({ type: 'UPLOAD', docId: doc.id, defaultFolderId: doc.folder_id })}
              onOpenHistory={(doc) => setActiveModal({ type: 'VERSION_HISTORY', doc })}
              onEditDoc={(doc) => setActiveModal({ type: 'EDIT_DOC', doc })}
              onToggleArchive={toggleArchive}
              onDeleteDoc={deleteDoc}
              onUpload={() => setActiveModal({ type: 'UPLOAD', defaultFolderId: selectedFolderId || undefined })}
            />
          )}
        </div>
      </div>

      <DocModals
        activeModal={activeModal}
        folders={folders}
        canWrite={canWrite}
        downloadDoc={downloadDoc}
        setActiveModal={setActiveModal}
        onSuccess={handleModalSuccess}
      />
    </div>
  );
}
