import { DocFolder, DocumentItem, DocUsageSummary } from '@/lib/docs/docTypes';

export interface DocLibraryState {
  folders: DocFolder[];
  documents: DocumentItem[];
  selectedFolderId: string | null;
  searchQuery: string;
  statusFilter: 'ACTIVE' | 'ARCHIVED' | 'DELETED';
  usage: DocUsageSummary | null;
  isLoading: boolean;
  isFeatureOff: boolean;
  isStorageMissing: boolean;
  error: string | null;
}

export type ActiveModal =
  | null
  | { type: 'UPLOAD'; docId?: string; defaultFolderId?: string }
  | { type: 'NEW_FOLDER'; parentId?: string | null }
  | { type: 'LINK'; folderId: string }
  | { type: 'VERSION_HISTORY'; doc: DocumentItem }
  | { type: 'EDIT_DOC'; doc: DocumentItem };

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  const val = bytes / Math.pow(k, i);
  const formatted = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 }).format(val);
  return `${formatted} ${sizes[i]}`;
}
