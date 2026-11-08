import type React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import type { Folder } from './types';

interface Params {
  company_code?: string; list_id: string; folders: Folder[]; selectedFolderId: string;
  setDraggedOverFolderId: (id: string | null) => void;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
}
export function useWarehouseFolderDnD({ setDraggedOverFolderId }: Params) {
  const { t } = useLanguage();
  return { handleDrop: async (event: React.DragEvent, _target: string) => {
    event.preventDefault();
    setDraggedOverFolderId(null);
    toast.info(t('재고 위치 이동은 준비 중입니다.'));
  } };
}
