'use client';

import { useState } from 'react';
import { z } from 'zod';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2Uuid } from '@/components/collaboration/CollaborationV2Provider';
import type { PartyRow, ProjectInput } from './projectV2Types';

const inputSchema = z.object({
  project_code: z.string().trim().min(1).max(200), name: z.string().trim().min(1).max(200),
  party_id: v2Uuid.nullable(), starts_on: z.iso.date(), ends_on: z.iso.date().nullable(),
}).strict();
interface Props { parties: PartyRow[]; onClose: () => void; onSubmit: (input: ProjectInput) => Promise<boolean> }
export default function ProjectCreateModal({ parties, onClose, onSubmit }: Props) {
  const { t } = useLanguage();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [party, setParty] = useState('');
  const [starts, setStarts] = useState('');
  const [ends, setEnds] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={t('새 프로젝트')}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <form className="bg-white dark:bg-neutral-900 p-6 rounded-xl space-y-3 w-full max-w-lg" onSubmit={async event => {
      event.preventDefault();
      if (saving) return;
      const input = inputSchema.safeParse({ project_code: code, name, party_id: party === '' ? null : party,
        starts_on: starts, ends_on: ends === '' ? null : ends });
      if (!input.success || (ends && ends < starts) || (party && !parties.some(row => row.id === party))) { setFailed(true); return; }
      setSaving(true);
      try { setFailed(!await onSubmit(input.data)); } finally { setSaving(false); }
    }}>
      <h2>{t('새 프로젝트 생성')}</h2>
      <label className="block">{t('프로젝트 코드')}<input required maxLength={200} value={code} onChange={event => setCode(event.target.value)} className="block border p-2 w-full" /></label>
      <label className="block">{t('프로젝트명')}<input required maxLength={200} value={name} onChange={event => setName(event.target.value)} className="block border p-2 w-full" /></label>
      <label className="block">{t('거래처')}<select value={party} onChange={event => setParty(event.target.value)} className="border p-2">
        <option value="">{t('미지정')}</option>{parties.map(row => <option key={row.id} value={row.id}>{row.legal_name}</option>)}
      </select></label>
      <label className="block">{t('시작일')}<input required type="date" value={starts} onChange={event => setStarts(event.target.value)} className="border p-2" /></label>
      <label className="block">{t('종료일')}<input type="date" min={starts} value={ends} onChange={event => setEnds(event.target.value)} className="border p-2" /></label>
      <p>{t('예산·수주 연결·마일스톤은 준비 중입니다.')}</p>
      {failed && <p role="alert">{t('프로젝트 생성에 실패했습니다. 입력값을 확인하세요.')}</p>}
      <button type="button" disabled={saving} onClick={onClose}>{t('취소')}</button>
      <button disabled={saving || !code.trim() || !name.trim() || !starts}>{t('생성')}</button>
    </form>
  </div></ModalPortal>;
}
