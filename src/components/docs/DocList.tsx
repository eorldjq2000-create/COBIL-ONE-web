'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import type { DocumentRow } from './docV2Types';

interface Props {
  documents: DocumentRow[]; saving: boolean; onEditDoc: (doc: DocumentRow) => void;
  onOpenHistory: (doc: DocumentRow) => void; onToggleArchive: (doc: DocumentRow) => void; onDeleteDoc: (doc: DocumentRow) => void;
}
export default function DocList(props: Props) {
  const { t } = useLanguage();
  const statusLabels = new Map([
    ['DRAFT', t('DRAFT')],
    ["ACTIVE", t("ACTIVE")],
    ["ARCHIVED", t("ARCHIVED")],
    ["CANCELLED", t("CANCELLED")],
  ]);
  return <ul className="space-y-3">{props.documents.map(doc => <li key={doc.id} className="border rounded p-3 space-y-2">
    <strong>{doc.title}</strong><p>{doc.document_no} · {t('버전')} {doc.current_version} · {statusLabels.get(doc.status) ?? t('상태 확인 필요')}</p>
    <div className="flex flex-wrap gap-3">
      <button disabled={props.saving || doc.status !== 'ACTIVE'} onClick={() => props.onEditDoc(doc)}>{t('정보 수정')}</button>
      <button onClick={() => props.onOpenHistory(doc)}>{t('버전 기록')}</button>
      <button disabled={props.saving || doc.status !== 'ACTIVE'} onClick={() => props.onToggleArchive(doc)}>{t('보관')}</button>
      <button disabled={props.saving} onClick={() => props.onDeleteDoc(doc)}>{t('문서 취소')}</button>
      <button disabled>{t('내려받기')} · {t('준비 중')}</button>
    </div>
  </li>)}</ul>;
}
