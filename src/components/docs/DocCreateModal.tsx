'use client';

import { useState } from 'react';
import { z } from 'zod';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useCollaborationV2, v2Uuid } from '@/components/collaboration/CollaborationV2Provider';
import type { FolderRow } from './docV2Types';

export default function DocCreateModal({ folders, onClose, onSuccess }: {
  folders: FolderRow[]; onClose: () => void; onSuccess: () => void;
}) {
  const { t } = useLanguage();
  const scope = useCollaborationV2();
  const write = useV2Mutation('doc-documents', scope.context);
  const [folder, setFolder] = useState('');
  const [title, setTitle] = useState('');
  const [failed, setFailed] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={t('문서 등록')}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <form className="bg-white dark:bg-neutral-900 rounded-xl p-6 space-y-3" onSubmit={async event => {
      event.preventDefault();
      if (!scope.ready || write.loading) return;
      const input = z.object({ folder_id: v2Uuid, title: z.string().trim().min(1).max(2000) }).strict().safeParse({ folder_id: folder, title });
      if (!input.success || !folders.some(row => row.id === folder)) { setFailed(true); return; }
      try { await write.mutate(input.data, { headers: { 'Idempotency-Key': idempotencyKey } }); onSuccess(); } catch { setFailed(true); }
    }}>
      <h2>{t('문서 등록')}</h2>
      <label>{t('문서 폴더')}<select required value={folder} onChange={event => setFolder(event.target.value)} className="border p-2">
        <option value="">{t('선택하세요')}</option>{folders.map(row => <option key={row.id} value={row.id}>{row.folder_name}</option>)}
      </select></label>
      <label>{t('문서 제목')}<input required maxLength={2000} value={title} onChange={event => setTitle(event.target.value)} className="border p-2" /></label>
      <p>{t('문서 제목과 폴더를 등록합니다. 파일 업로드는 준비 중입니다.')}</p>
      {failed && <p role="alert">{t('문서 등록에 실패했습니다.')}</p>}
      <button type="button" onClick={onClose}>{t('취소')}</button>
      <button disabled={write.loading || !folder || !title.trim()}>{t('등록')}</button>
    </form>
  </div></ModalPortal>;
}
