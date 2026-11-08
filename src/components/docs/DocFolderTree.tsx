'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import type { FolderRow } from './docV2Types';
import type { DocFolder } from '@/lib/docs/docTypes';

type AnyFolder = FolderRow | DocFolder;

interface Props {
  folders: AnyFolder[];
  selectedFolderId: string | null;
  onSelectFolder: (id: string | null) => void;
}

export default function DocFolderTree({ folders, selectedFolderId, onSelectFolder }: Props) {
  const { t } = useLanguage();
  return <nav aria-label={t('폴더 탐색')} className="space-y-2">
    <button aria-pressed={selectedFolderId === null} onClick={() => onSelectFolder(null)}>{t('전체 문서')}</button>
    <ul>{folders.map(folder => {
      const name = 'folder_name' in folder ? folder.folder_name : folder.name;
      const path = 'folder_path' in folder ? folder.folder_path : '';
      const isRestricted = 'access' in folder && (folder.access?.mode === 'MANAGERS' || folder.access?.mode === 'LIST');
      return <li key={folder.id}>
        <button aria-pressed={selectedFolderId === folder.id} onClick={() => onSelectFolder(folder.id)} className="p-2">
          {name}
        </button>
        {path && <span className="text-xs text-neutral-500">{path}</span>}
        {isRestricted && <span className="text-xs text-neutral-400">{t('제한된 폴더')}</span>}
      </li>;
    })}</ul>
  </nav>;
}
