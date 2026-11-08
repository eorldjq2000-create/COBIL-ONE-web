import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import type { Folder } from './types';

interface Params { company_code?: string; list_id: string; apiFetch: (url: string, init?: RequestInit) => Promise<Response> }
export function useWarehouseFolderOperations(_params: Params) {
  const { t } = useLanguage();
  const pending = async () => { toast.info(t('폴더 유형·내용 삭제는 준비 중입니다. 보관위치 관리에서 설정하세요.')); };
  return {
    handleAddFolder: async (_input: {
      newFolderName: string; newFolderType: 'GENERAL' | 'CONSUMABLE'; setNewFolderName: (value: string) => void;
      setNewFolderType: (value: 'GENERAL' | 'CONSUMABLE') => void; setIsAddingFolder: (value: boolean) => void;
    }) => pending(),
    handleSaveFolderName: async (_input: { folderId: string; editingFolderName: string; setEditingFolderId: (value: string | null) => void }) => pending(),
    handleDeleteFolder: async (_input: {
      deletingFolder: Folder | null; deleteOption: 'KEEP_ITEMS' | 'DELETE_ITEMS'; selectedFolderId: string;
      setSelectedFolderId: (value: string) => void; setDeletingFolder: (value: Folder | null) => void;
    }) => pending(),
  };
}
