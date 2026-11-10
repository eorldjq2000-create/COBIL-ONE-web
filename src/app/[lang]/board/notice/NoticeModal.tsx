'use client';

import { useState } from 'react';
import { z } from 'zod';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Item } from '@/hooks/v2/useV2Item';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useCollaborationV2, v2Uuid } from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import type { Notice, NoticeDetail, BoardRow } from './types';

interface Props {
  isOpen: boolean; onClose: () => void; canPostGlobal: boolean; notice?: Notice; onSaved?: () => void;
  company_code?: string; userName?: string; userRank?: string; userRole?: string; userUid?: string;
}
const text = z.string().trim().min(1).max(1000);
function NoticeForm({ notice, detail, boards, canPostGlobal, userRank, onClose, onSaved }: {
  notice?: Notice; detail?: NoticeDetail; boards: BoardRow[]; canPostGlobal: boolean; userRank?: string; onClose: () => void; onSaved?: () => void;
}) {
  const { t } = useLanguage();
  const scope = useCollaborationV2();
  const write = useV2Mutation('board-posts', scope.context);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [board, setBoard] = useState(notice?.board_id ?? '');
  const [title, setTitle] = useState(notice?.title ?? '');
  const [body, setBody] = useState(detail?.body ?? '');
  const [global, setGlobal] = useState(false);
  const [failed, setFailed] = useState(false);
  return <form className="space-y-3" onSubmit={async event => {
    event.preventDefault();
    if (!scope.ready || write.loading || (notice && notice.status !== 'DRAFT')) return;
    const titleValue = text.safeParse(title), bodyValue = text.safeParse(body);
    if (!titleValue.success || !bodyValue.success) { setFailed(true); return; }
    try {
      if (notice) {
        await write.mutate(
          { title: titleValue.data, body: bodyValue.data, row_version: notice.row_version },
          { id: notice.id, method: 'PATCH', headers: { 'Idempotency-Key': idempotencyKey } }
        );
      } else {
        if (!v2Uuid.safeParse(board).success || !boards.some(row => row.id === board) || !scope.memberId) { setFailed(true); return; }
        await write.mutate(
          {
            board_id: board, author_id: scope.memberId, title: titleValue.data, body: bodyValue.data,
            published_at: null, is_pinned: false, is_global: canPostGlobal && global, author_rank: userRank || null,
          },
          { headers: { 'Idempotency-Key': idempotencyKey } }
        );
      }
      onSaved?.(); onClose();
    } catch { setFailed(true); }
  }}>
    <h2>{notice ? t('공지 수정') : t('새 공지사항 작성')}</h2>
    {!notice && <label className="block">{t('게시판')}<select required aria-label={t('게시판')} value={board} onChange={event => setBoard(event.target.value)} className="border p-2">
      <option value="">{t('선택하세요')}</option>{boards.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
    </select></label>}
    <label className="block">{t('제목')}<input required aria-label={t('제목')} maxLength={1000} value={title} onChange={event => setTitle(event.target.value)} className="block border p-2 w-full" /></label>
    <label className="block">{t('내용')}<textarea required aria-label={t('내용')} maxLength={1000} value={body} onChange={event => setBody(event.target.value)} className="block border p-2 w-full" /></label>
    {!notice && canPostGlobal && <label><input type="checkbox" checked={global} onChange={event => setGlobal(event.target.checked)} />{t('전체공지')}</label>}
    {failed && <p role="alert">{t('공지 저장에 실패했습니다.')}</p>}
    <button type="button" onClick={onClose}>{t('취소')}</button>
    <button disabled={write.loading || !title.trim() || !body.trim() || (!notice && !board)}>{t('저장')}</button>
  </form>;
}
export function NoticeModal(props: Props) {
  const { t } = useLanguage();
  const scope = useCollaborationV2();
  const boards = useV2List<BoardRow>('boards', { limit: 200 }, { ...scope.context, enabled: scope.ready && props.isOpen && !props.notice });
  const detail = useV2Item<NoticeDetail>('board-posts', props.notice?.id, { ...scope.context, enabled: scope.ready && props.isOpen && Boolean(props.notice) });
  if (!props.isOpen) return null;
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={props.notice ? t('공지 수정') : t('새 공지사항 작성')}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <section className="bg-white dark:bg-neutral-900 rounded-xl p-6 w-full max-w-2xl space-y-3">
      <V2LoadState loading={boards.loading || detail.loading} error={boards.error || detail.error} />
      {props.notice?.status === 'PUBLISHED' ? <p>{t('게시된 공지는 제목과 본문을 수정할 수 없습니다.')}</p> :
        (!props.notice || detail.data) && <NoticeForm key={props.notice?.id ?? 'new'} {...props} detail={detail.data ?? undefined} boards={boards.data ?? []} />}
    </section>
  </div></ModalPortal>;
}
