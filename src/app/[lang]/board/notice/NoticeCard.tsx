'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Item } from '@/hooks/v2/useV2Item';
import { useCollaborationV2 } from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import type { Notice, NoticeDetail } from './types';

interface Props {
  notice: Notice; isExpanded: boolean; onToggleExpand: () => void;
  onTogglePin: (event: React.MouseEvent) => void; onDelete: (event: React.MouseEvent) => void;
  isAuthorOrMaster: boolean; authorDisplayRank: string; formattedDate: string; lang?: string;
  authorName?: string; saving?: boolean; onEdit?: () => void; onPublish?: () => void; onToggleGlobal?: () => void;
}
export function NoticeCard(props: Props) {
  const { t } = useLanguage();
  const statusLabels = new Map([
    ["DRAFT", t("DRAFT")],
    ["PUBLISHED", t("PUBLISHED")],
    ["ARCHIVED", t("ARCHIVED")],
    ["CANCELLED", t("CANCELLED")],
  ]);
  const scope = useCollaborationV2();
  const detail = useV2Item<NoticeDetail>('board-posts', props.notice.id,
    { ...scope.context, enabled: scope.ready && props.isExpanded });
  const editable = ['DRAFT', 'PUBLISHED'].includes(props.notice.status);
  return <article className="border rounded-xl p-5 space-y-3">
    <button aria-expanded={props.isExpanded} onClick={props.onToggleExpand}><h2>{props.notice.title}</h2></button>
    <p>{statusLabels.get(props.notice.status) ?? t('상태 확인 필요')} · {props.authorName ?? t('이름 확인 필요')} · {props.authorDisplayRank} · {props.formattedDate}</p>
    {props.notice.is_pinned && <span>{t('상단고정')}</span>}
    {props.notice.is_global && <span>{t('전체공지')}</span>}
    {props.isExpanded && <section>
      <V2LoadState loading={detail.loading} error={detail.error} retry={detail.refetch} />
      <p className="whitespace-pre-wrap">{typeof detail.data?.body === 'string' ? detail.data.body : t('본문을 확인할 수 없습니다.')}</p>
    </section>}
    {props.isAuthorOrMaster && <div className="flex flex-wrap gap-3">
      <button disabled={!editable || props.saving} onClick={props.onTogglePin}>{props.notice.is_pinned ? t('고정 해제') : t('상단 고정')}</button>
      {props.onToggleGlobal && <button disabled={!editable || props.saving} onClick={props.onToggleGlobal}>{t('전체공지 변경')}</button>}
      <button disabled={props.saving} onClick={props.onDelete}>{t('공지 취소')}</button>
      {props.notice.status === 'DRAFT' && <>
        <button disabled={props.saving} onClick={props.onEdit}>{t('제목·본문 수정')}</button>
        <button disabled={props.saving} onClick={props.onPublish}>{t('공지 게시')}</button>
      </>}
    </div>}
  </article>;
}
