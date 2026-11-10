'use client';

import { useState } from 'react';
import { z } from 'zod';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useCollaborationV2 } from '@/components/collaboration/CollaborationV2Provider';
import type { DocumentRow } from './docV2Types';

interface Props { doc: DocumentRow; onClose: () => void; onSuccess: () => void }
export default function DocEditModal({ doc, onClose, onSuccess }: Props) {
  const { t } = useLanguage();
  const scope = useCollaborationV2();
  const write = useV2Mutation('doc-documents', scope.context);
  const [title, setTitle] = useState(doc.title);
  const [failed, setFailed] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={t('문서 정보 수정')}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <form className="bg-white dark:bg-neutral-900 rounded-xl p-6 space-y-3" onSubmit={async event => {
      event.preventDefault();
      const value = z.string().trim().min(1).max(2000).safeParse(title);
      if (!scope.ready || !value.success || doc.status !== 'ACTIVE' || write.loading) return;
      try {
        await write.mutate(
          { title: value.data, row_version: doc.row_version },
          { id: doc.id, method: 'PATCH', headers: { 'Idempotency-Key': idempotencyKey } }
        );
        onSuccess();
      } catch { setFailed(true); }
    }}>
      <h2>{t('문서 정보 수정')}</h2>
      <label>{t('제목')}<input required maxLength={2000} value={title} disabled={doc.status !== 'ACTIVE'} onChange={event => setTitle(event.target.value)} className="border p-2" /></label>
      <p>{t('태그·설명·보존 기한·법적 보존 설정은 준비 중입니다.')}</p>
      {failed && <p role="alert">{t('문서 수정에 실패했습니다.')}</p>}
      <button type="button" onClick={onClose}>{t('취소')}</button>
      <button disabled={write.loading || doc.status !== 'ACTIVE' || !title.trim()}>{t('저장')}</button>
    </form>
  </div></ModalPortal>;
}
