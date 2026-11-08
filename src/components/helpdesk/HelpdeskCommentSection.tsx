'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { HelpdeskCommentRow } from './helpdeskV2Types';

interface Props {
  comments: HelpdeskCommentRow[]; disabled?: boolean;
  onAddComment: (body: string, internal: boolean) => Promise<void>;
}
export default function HelpdeskCommentSection({ comments, disabled, onAddComment }: Props) {
  const { t } = useLanguage();
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  return <section className="space-y-3">
    <h3>{t('댓글')}</h3>
    <ul>{comments.map(comment => <li key={comment.id} className="border p-3">
      <p>{comment.body}</p>{comment.is_internal && <span>{t('내부 댓글')}</span>}
    </li>)}</ul>
    <form onSubmit={async event => {
      event.preventDefault();
      if (disabled || saving || !body.trim()) return;
      setSaving(true); setFailed(false);
      try { await onAddComment(body.trim(), internal); setBody(''); }
      catch { setFailed(true); }
      finally { setSaving(false); }
    }} className="space-y-2">
      <label className="block">{t('댓글 내용')}<textarea value={body} maxLength={5000} disabled={disabled || saving}
        onChange={event => setBody(event.target.value)} className="block border p-2 w-full" /></label>
      <label><input type="checkbox" checked={internal} disabled={disabled || saving} onChange={event => setInternal(event.target.checked)} />{t('내부 댓글')}</label>
      <button disabled={disabled || saving || !body.trim()}>{t('댓글 등록')}</button>
      {disabled && <p>{t('종결된 티켓은 댓글을 추가할 수 없습니다.')}</p>}
      {failed && <p role="alert">{t('댓글 등록에 실패했습니다.')}</p>}
    </form>
  </section>;
}
