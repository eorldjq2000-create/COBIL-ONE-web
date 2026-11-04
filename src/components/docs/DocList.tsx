'use client';

import React, { useState } from 'react';
import { Download, FileText, History, Link as LinkIcon, MoreVertical, Pencil, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toKstDateString } from '@/lib/kst';
import { DocumentItem } from '@/lib/docs/docTypes';
import { formatBytes } from './docUiTypes';
import DocEmptyState from './DocEmptyState';

interface DocListProps {
  documents: DocumentItem[];
  canWrite: boolean;
  onDownload: (doc: DocumentItem) => void;
  onNewVersion: (doc: DocumentItem) => void;
  onOpenHistory: (doc: DocumentItem) => void;
  onEditDoc: (doc: DocumentItem) => void;
  onToggleArchive: (doc: DocumentItem) => void;
  onDeleteDoc: (doc: DocumentItem) => void;
  onUpload?: () => void;
}

export default function DocList({
  documents,
  canWrite,
  onDownload,
  onNewVersion,
  onOpenHistory,
  onEditDoc,
  onToggleArchive,
  onDeleteDoc,
  onUpload,
}: DocListProps) {
  const { t } = useLanguage();
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  if (documents.length === 0) {
    return <DocEmptyState canWrite={canWrite} onUpload={onUpload} />;
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-xs">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/75 dark:bg-neutral-800/40 text-neutral-500 dark:text-neutral-400 font-semibold">
            <th className="py-2.5 px-3">{t('제목')}</th>
            <th className="py-2.5 px-3 w-16">{t('버전')}</th>
            <th className="py-2.5 px-3 w-20">{t('크기')}</th>
            <th className="py-2.5 px-3 w-24">{t('수정일')}</th>
            <th className="py-2.5 px-3 w-24">{t('올린 사람')}</th>
            <th className="py-2.5 px-3 w-12 text-center">{t('작업')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60">
          {documents.map((doc) => {
            const isLink = doc.kind === 'LINK_APPROVAL' || doc.kind === 'LINK_TRADE';
            const dateStr = doc.updated_at ? toKstDateString(new Date(doc.updated_at)) : '-';
            const isMenuOpen = menuOpenId === doc.id;

            return (
              <tr key={doc.id} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-800/30 transition">
                <td className="py-2.5 px-3">
                  <div className="flex items-center gap-2">
                    {isLink ? (
                      <LinkIcon className="w-4 h-4 text-sky-600 shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                    )}
                    <span
                      onClick={() => onDownload(doc)}
                      className="font-medium text-neutral-900 dark:text-neutral-100 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer truncate max-w-xs"
                    >
                      {doc.title}
                    </span>
                    {doc.legal_hold && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                        <ShieldAlert className="w-3 h-3" />
                        {t('보존')}
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-2.5 px-3 text-neutral-600 dark:text-neutral-400 font-mono">
                  {isLink ? t('연결') : `v${doc.current_version}`}
                </td>
                <td className="py-2.5 px-3 text-neutral-600 dark:text-neutral-400">
                  {isLink ? '-' : formatBytes(doc.size_bytes)}
                </td>
                <td className="py-2.5 px-3 text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                  {dateStr}
                </td>
                <td className="py-2.5 px-3 text-neutral-600 dark:text-neutral-400 truncate max-w-[6rem]">
                  {doc.created_by || '-'}
                </td>
                <td className="py-2.5 px-3 text-center relative">
                  <button
                    type="button"
                    onClick={() => setMenuOpenId(isMenuOpen ? null : doc.id)}
                    className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded-md"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {isMenuOpen && (
                    <div className="absolute right-3 top-8 z-30 w-36 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg py-1 text-xs text-left select-none">
                      <button
                        type="button"
                        onClick={() => { setMenuOpenId(null); onDownload(doc); }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {t('내려받기')}
                      </button>
                      {!isLink && canWrite && (
                        <button
                          type="button"
                          onClick={() => { setMenuOpenId(null); onNewVersion(doc); }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          {t('새 버전')}
                        </button>
                      )}
                      {!isLink && (
                        <button
                          type="button"
                          onClick={() => { setMenuOpenId(null); onOpenHistory(doc); }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200"
                        >
                          <History className="w-3.5 h-3.5" />
                          {t('버전 기록')}
                        </button>
                      )}
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => { setMenuOpenId(null); onEditDoc(doc); }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          {t('정보 수정')}
                        </button>
                      )}
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => { setMenuOpenId(null); onToggleArchive(doc); }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200"
                        >
                          {doc.status === 'ARCHIVED' ? t('복구') : t('보관')}
                        </button>
                      )}
                      {canWrite && !doc.legal_hold && (
                        <button
                          type="button"
                          onClick={() => { setMenuOpenId(null); onDeleteDoc(doc); }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {t('삭제')}
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
