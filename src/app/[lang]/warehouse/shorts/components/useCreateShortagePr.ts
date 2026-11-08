'use client';

import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import type { ShortagePrRow } from './shorts.logic';

export function useCreateShortagePr(_params: { lang: string }) {
  const { t } = useLanguage();
  const createPr = async (_rows: ShortagePrRow[], _today: string): Promise<boolean> => {
    toast.info(t('구매요청 품목·수량 연결은 준비 중입니다.'));
    return false;
  };
  return { createPr, submitting: false };
}
