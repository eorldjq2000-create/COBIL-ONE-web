'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useRecruitingAts } from '@/hooks/useRecruitingAts';
import { applicationTransitions } from '@/hooks/recruiting/recruitingAtsActions';
import HrPending from '@/components/hr/HrPending';

export default function RecruitingContent() {
  const { t } = useLanguage();
  const ats = useRecruitingAts();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [postingNo, setPostingNo] = useState('');
  const [title, setTitle] = useState('');
  const [openedOn, setOpenedOn] = useState('');
  const [closesOn, setClosesOn] = useState('');
  const [privacyVersion, setPrivacyVersion] = useState('');
  const act = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try { await action(); } catch { setFailed(true); } finally { setBusy(false); }
  };
  return <main className="p-6 space-y-4">
    <h1>{t('채용 공고 및 지원서 심사')}</h1>
    <HrPending title={t("지원자 성명·지원자 등록·이력서·AI 평가·자동 파기")} actions={['지원자 등록', '개인정보 파기']} />
    {(ats.error || failed) && <p role="alert">{t('채용 처리에 실패했습니다. 입력과 현재 단계를 확인하세요.')}</p>}
    {ats.loading && <p role="status">{t('불러오는 중...')}</p>}
    <label>{t('채용 공고')}<select value={ats.selectedPostingId ?? ''} onChange={event => ats.setSelectedPostingId(event.target.value || null)}>
      <option value="">{t('선택하세요')}</option>
      {ats.postings.map(posting => <option key={posting.id} value={posting.id}>{posting.title}</option>)}
    </select></label>
    <ul>{ats.applications.map(application => {
      const candidate = ats.candidates.find(item => item.id === application.candidate_id);
      return <li key={application.id} className="p-3 space-y-2 border-b">
        <p>{candidate?.contact_masked ?? t('마스킹 연락처 없음')} · {application.applied_at} · {application.status}</p>
        {applicationTransitions[application.status]?.map(next => <button type="button" key={next} disabled={busy}
          onClick={() => void act(() => ats.updateCandidateStage(application.id, next))} className="min-h-[44px] px-3 border rounded">
          {t('단계 변경')}: {next}
        </button>)}
      </li>;
    })}</ul>
    <form className="grid gap-3 max-w-md" onSubmit={event => {
      event.preventDefault();
      void act(() => ats.createPosting({ posting_no: postingNo, title, opened_on: openedOn,
        closes_on: closesOn === '' ? null : closesOn, privacy_notice_version: privacyVersion }));
    }}>
      <label>{t('공고 번호')}<input required value={postingNo} onChange={event => setPostingNo(event.target.value)} /></label>
      <label>{t('공고 제목')}<input required value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>{t('게시일')}<input type="date" required value={openedOn} onChange={event => setOpenedOn(event.target.value)} /></label>
      <label>{t('마감일')}<input type="date" min={openedOn} value={closesOn} onChange={event => setClosesOn(event.target.value)} /></label>
      <label>{t('개인정보 고지 버전')}<input required value={privacyVersion} onChange={event => setPrivacyVersion(event.target.value)} /></label>
      <button disabled={busy || ats.saving || !postingNo.trim() || !title.trim() || !openedOn || !privacyVersion.trim()}
        className="min-h-[44px] border rounded">{t('공고 기본정보 저장')}</button>
    </form>
  </main>;
}
