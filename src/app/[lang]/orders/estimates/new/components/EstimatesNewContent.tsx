'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useQuotations } from '../../../quotations/components/useQuotations';
import { useQuotationForm } from '../../../quotations/components/useQuotationForm';
import QuotationForm from '../../../quotations/components/QuotationForm';

export default function EstimatesNewContent() {
  const { t } = useLanguage();
  const router = useLocalizedRouter();
  const data = useQuotations();
  const form = useQuotationForm(data.clients, data.masterItems, () => router.push('/orders/estimates'));
  return (
    <main className="p-6 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">{t('견적서 작성')}</h1>
      {data.error ? <p role="alert">{t('기초 데이터를 불러오지 못했습니다.')}</p> :
        data.loading ? <p>{t('불러오는 중...')}</p> :
          <QuotationForm form={form} clients={data.clients} masterItems={data.masterItems} onCancel={() => router.push('/orders/estimates')} />}
    </main>
  );
}
