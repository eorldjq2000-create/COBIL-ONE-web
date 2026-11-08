'use client';

import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import { row, useHrRows } from '@/hooks/hr/useHrRows';
import HrPending from '@/components/hr/HrPending';

const logSchema = z.object({ ...row, applicant_id: z.uuid(), downloaded_by: z.uuid(), downloaded_at: z.string() });

export default function RecruitingLogsContent() {
  const { t } = useLanguage();
  const query = useHrRows('download-logs', logSchema);
  return <main className="p-6 space-y-4">
    <h1>{t('채용 데이터 다운로드 이력')}</h1>
    <HrPending title={t("감사 이력 내보내기")} actions={['엑셀 내보내기']} />
    {query.error && <p role="alert">{t('감사 이력을 불러오지 못했습니다.')}</p>}
    {query.loading && <p role="status">{t('불러오는 중...')}</p>}
    <table><thead><tr><th>{t('지원자 ID')}</th><th>{t('담당자 ID')}</th><th>{t('다운로드 일시')}</th></tr></thead>
      <tbody>{query.data?.map(log => <tr key={log.id}>
        <td>{log.applicant_id}</td><td>{log.downloaded_by}</td>
        <td>{new Date(log.downloaded_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</td>
      </tr>)}</tbody>
    </table>
  </main>;
}
