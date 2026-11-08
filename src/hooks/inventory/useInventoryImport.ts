import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import type { PreviewImportResponse, CommitImportResponse } from '@/lib/excel/inventoryImport';

interface UseInventoryImportProps {
  listId: string;
  folderId: string;
  folderType?: 'GENERAL' | 'CONSUMABLE';
  onSuccess?: () => void;
}

export function useInventoryImport(_props: UseInventoryImportProps) {
  const { t } = useLanguage();
  const [file, setFile] = useState<File | null>(null);
  const unavailable = useCallback(() => {
    toast.info(t('준비 중: 재고 엑셀 검증·일괄 반영 API가 필요합니다.'));
  }, [t]);
  const selectFile = useCallback(async (selectedFile: File) => {
    setFile(selectedFile);
    unavailable();
  }, [unavailable]);
  const updateMapping = useCallback(async (_header: string, _field: string | null) => {
    unavailable();
  }, [unavailable]);
  const executeCommit = useCallback(async (): Promise<CommitImportResponse | null> => {
    unavailable();
    return null;
  }, [unavailable]);
  const downloadErrorRows = useCallback(async () => { unavailable(); }, [unavailable]);
  const reset = useCallback(() => { setFile(null); }, []);

  // 미리보기 없이는 기존 모달의 등록 버튼도 활성화되지 않는다.
  return {
    file, loading: false, previewData: null as PreviewImportResponse | null,
    customMapping: {} as Record<string, string | null>, selectFile, updateMapping,
    executeCommit, downloadErrorRows, reset,
  };
}
