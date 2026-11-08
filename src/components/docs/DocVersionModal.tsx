'use client';

import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useCollaborationV2 } from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import type { DocumentRow, VersionRow } from './docV2Types';

export default function DocVersionModal({ doc, onClose }: { doc: DocumentRow; onClose: () => void }) {
  const { t } = useLanguage();
  const scope = useCollaborationV2();
  const versions = useV2List<VersionRow>('doc-versions', { filters: { document_id: doc.id }, limit: 200 },
    { ...scope.context, enabled: scope.ready });
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={t('버전 기록')}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-xl space-y-3">
      <h2>{doc.title} · {t('버전 기록')}</h2>
      <V2LoadState error={versions.error} loading={versions.loading} retry={versions.refetch} />
      <ul>{(versions.data ?? []).map(version => <li key={version.id}>
        {t('버전')} {version.version_no} · {version.change_summary} · {version.created_at}
      </li>)}</ul>
      <button disabled>{t('새 버전')} · {t('준비 중')}</button>
      <button disabled>{t('내려받기')} · {t('준비 중')}</button>
      <button onClick={onClose}>{t('닫기')}</button>
    </section>
  </div></ModalPortal>;
}
