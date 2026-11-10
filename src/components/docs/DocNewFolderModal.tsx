'use client';

import { useState } from 'react';
import { z } from 'zod';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useCollaborationV2, v2Uuid } from '@/components/collaboration/CollaborationV2Provider';
import type { FolderRow } from './docV2Types';

const folderSchema = z.object({
  parent_id: v2Uuid.nullable(), folder_name: z.string().trim().min(1).max(2000), folder_path: z.string().trim().min(1).max(2000),
}).strict();
interface Props { folders: FolderRow[]; defaultParentId?: string | null; onClose: () => void; onSuccess: () => void }
export default function DocNewFolderModal({ folders, defaultParentId, onClose, onSuccess }: Props) {
  const { t } = useLanguage();
  const scope = useCollaborationV2();
  const write = useV2Mutation('doc-folders', scope.context);
  const [parent, setParent] = useState(defaultParentId ?? '');
  const [name, setName] = useState('');
  const [path, setPath] = useState('');
  const [failed, setFailed] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={t('새 폴더')}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <form className="bg-white dark:bg-neutral-900 rounded-xl p-6 space-y-3 w-full max-w-lg" onSubmit={async event => {
      event.preventDefault();
      if (!scope.ready || write.loading) return;
      const input = folderSchema.safeParse({ parent_id: parent === '' ? null : parent, folder_name: name, folder_path: path });
      if (!input.success || (parent && !folders.some(folder => folder.id === parent))) { setFailed(true); return; }
      try { await write.mutate(input.data, { headers: { 'Idempotency-Key': idempotencyKey } }); onSuccess(); } catch { setFailed(true); }
    }}>
      <h2>{t('새 폴더')}</h2>
      <label className="block">{t('상위 폴더')}<select value={parent} onChange={event => setParent(event.target.value)} className="border p-2">
        <option value="">{t('(최상위)')}</option>{folders.map(folder => <option key={folder.id} value={folder.id}>{folder.folder_name}</option>)}
      </select></label>
      <label className="block">{t('폴더 이름')}<input required maxLength={2000} value={name} onChange={event => setName(event.target.value)} className="block border p-2 w-full" /></label>
      <label className="block">{t('폴더 경로')}<input required maxLength={2000} value={path} onChange={event => setPath(event.target.value)} className="block border p-2 w-full" /></label>
      <p>{t('폴더별 열람 권한·관리자 지정은 준비 중입니다.')}</p>
      {failed && <p role="alert">{t('폴더 생성에 실패했습니다.')}</p>}
      <button type="button" onClick={onClose}>{t('취소')}</button>
      <button disabled={write.loading || !name.trim() || !path.trim()}>{t('폴더 생성')}</button>
    </form>
  </div></ModalPortal>;
}
