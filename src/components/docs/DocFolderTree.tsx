'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Folder, Lock } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { DocFolder } from '@/lib/docs/docTypes';

interface DocFolderTreeProps {
  folders: DocFolder[];
  selectedFolderId: string | null;
  onSelectFolder: (id: string | null) => void;
}

export default function DocFolderTree({
  folders,
  selectedFolderId,
  onSelectFolder,
}: DocFolderTreeProps) {
  const { t } = useLanguage();
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());

  const toggleCollapse = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // 1단, 2단, 3단 계층 정렬
  const topFolders = folders.filter((f) => !f.parent_id);
  const getChildren = (parentId: string) => folders.filter((f) => f.parent_id === parentId);

  const renderFolderItem = (folder: DocFolder, level: number) => {
    const isSelected = selectedFolderId === folder.id;
    const children = getChildren(folder.id);
    const hasChildren = children.length > 0;
    const isCollapsed = collapsedIds.has(folder.id);
    const isRestricted = folder.access?.mode === 'MANAGERS' || folder.access?.mode === 'LIST';

    return (
      <div key={folder.id} className="select-none">
        <div
          onClick={() => onSelectFolder(folder.id)}
          className={`group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
            isSelected
              ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
              : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800/60'
          }`}
          style={{ paddingLeft: `${Math.max(0.6, level * 0.9)}rem` }}
        >
          <div className="flex items-center gap-1.5 truncate">
            {hasChildren ? (
              <button
                type="button"
                onClick={(e) => toggleCollapse(folder.id, e)}
                className="p-0.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
              >
                {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            ) : (
              <span className="w-3.5" />
            )}
            <Folder className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-indigo-600' : 'text-neutral-400'}`} />
            <span className="truncate">{folder.name}</span>
            {isRestricted && (
              <Lock className="w-3 h-3 text-neutral-400 shrink-0" aria-label={t('제한된 폴더')} />
            )}
          </div>
        </div>

        {hasChildren && !isCollapsed && (
          <div className="space-y-0.5 mt-0.5">
            {children.map((child) => renderFolderItem(child, level + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-1">
      <div
        onClick={() => onSelectFolder(null)}
        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
          selectedFolderId === null
            ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
            : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800/60'
        }`}
      >
        <Folder className={`w-3.5 h-3.5 ${selectedFolderId === null ? 'text-indigo-600' : 'text-neutral-400'}`} />
        <span>{t('전체 문서')}</span>
      </div>

      <div className="pt-1 space-y-0.5">
        {topFolders.map((f) => renderFolderItem(f, 1))}
      </div>
    </div>
  );
}
