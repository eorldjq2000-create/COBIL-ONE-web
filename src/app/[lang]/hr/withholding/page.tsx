'use client';

import { useState, useRef } from 'react';
import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import { row, useHrRows } from '@/hooks/hr/useHrRows';
import { toKstDateString } from '@/lib/kst';
import { v2Fetch } from '@/lib/v2/client';
import HrPending from '@/components/hr/HrPending';

const filingSchema = z.object({ ...row, document_no: z.string(), period_month: z.string(),
  status: z.string(), filed_at: z.string().nullable() });

export default function WithholdingPage() {
  const { t } = useLanguage();
  const [month, setMonth] = useState(toKstDateString().slice(0, 7));
  const [running, setRunning] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);
  const query = useHrRows('withholding-filings', filingSchema, { period_month: `${month}-01` }, /^\d{4}-\d{2}$/.test(month));

  const handleRunFiling = async () => {
    if (!query.context.enabled) return;
    setRunning(true);
    setActionError(null);
    try {
      const method = 'POST';
      const path = '/api/v2/engines/withholding/filing/run';
      const body = JSON.stringify({ year_month: month });
      const sig = JSON.stringify([method, path, body]);
      if (!idemRef.current || idemRef.current.sig !== sig) {
        idemRef.current = { sig, key: crypto.randomUUID() };
      }
      await v2Fetch(path, {
        method,
        body,
        headers: { 'Idempotency-Key': idemRef.current.key },
        ...query.context,
      });
      idemRef.current = null;
      await query.refetch();
    } catch {
      setActionError(t('원천세 집계 실행에 실패했습니다.'));
    } finally {
      setRunning(false);
    }
  };

  return <main className="p-6 space-y-4">
    <h1>{t('원천징수 신고 목록')}</h1>
    <HrPending title={t("원천징수 확정 및 신고")} actions={['정산 확정', '신고', '내보내기']} />
    <div className="flex items-center gap-3">
      <label>{t('조회 연월')}<input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label>
      <button type="button" disabled={running || query.loading || !/^\d{4}-\d{2}$/.test(month)}
        onClick={handleRunFiling} className="min-h-[44px] px-4 border rounded font-medium">
        {running ? t('집계 실행 중...') : t('원천세 집계 실행')}
      </button>
    </div>
    {(query.error || actionError) && <p role="alert">{actionError ?? t('원천징수 목록을 불러오지 못했습니다.')}</p>}
    {query.loading && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{query.data?.map(item => <li key={item.id} className="p-2 border-b">
      {item.document_no} · {item.period_month} · {item.status} · {item.filed_at ?? t('미신고')}
    </li>)}</ul>
  </main>;
}
