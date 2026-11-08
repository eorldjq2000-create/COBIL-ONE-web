'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

export interface BulkPasteRow {
  item_name?: string; quantity?: number | string; type?: string; target?: string; memo?: string;
  [key: string]: unknown;
}
export interface UseBulkTransactionPasteParams {
  company_code?: string | null; selectedListId?: string | null; onSuccess?: () => void;
}
export function useBulkTransactionPaste(_params: UseBulkTransactionPasteParams) {
  const { t } = useLanguage();
  const handleBulkPaste = async (_rows: Partial<BulkPasteRow>[]) => {
    toast.info(t('입출고 생성·엑셀 붙여넣기는 준비 중입니다.'));
  };
  return { handleBulkPaste, isProcessing: false };
}
