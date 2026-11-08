'use client';

import { useState } from 'react';
import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import { row, useHrRows } from '@/hooks/hr/useHrRows';
import { toKstDateString } from '@/lib/kst';
import HrPending from '@/components/hr/HrPending';

const filingSchema = z.object({ ...row, document_no: z.string(), period_month: z.string(),
  status: z.string(), filed_at: z.string().nullable() });

export default function WithholdingPage() {
  const { t } = useLanguage();
  const [month, setMonth] = useState(toKstDateString().slice(0, 7));
  const query = useHrRows('withholding-filings', filingSchema, { period_month: `${month}-01` }, /^\d{4}-\d{2}$/.test(month));
  return <main className="p-6 space-y-4">
    <h1>{t('원천징수 신고 목록')}</h1>
    <HrPending title={t("원천징수 계산·확정·신고")} actions={['정산 확정', '신고', '내보내기']} />
    <label>{t('조회 연월')}<input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label>
    {query.error && <p role="alert">{t('원천징수 목록을 불러오지 못했습니다.')}</p>}
    {query.loading && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{query.data?.map(item => <li key={item.id}>{item.document_no} · {item.period_month} · {item.status} · {item.filed_at ?? t('미신고')}</li>)}</ul>
  </main>;
}
