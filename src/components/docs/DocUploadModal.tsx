'use client';

import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import UnavailableFeature from '@/components/collaboration/UnavailableFeature';
import type { DocFolder } from '@/lib/docs/docTypes';

interface Props { folders: DocFolder[]; defaultFolderId?: string; docId?: string; onClose: () => void; onSuccess: () => void }
export default function DocUploadModal({ onClose }: Props) {
  const { t } = useLanguage();
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={t('파일 올리기')} className="fixed inset-0 z-50 bg-white dark:bg-neutral-900 p-6">
    <UnavailableFeature title={t("문서 파일 업로드·버전 연결")} />
    <button onClick={onClose}>{t('닫기')}</button>
  </div></ModalPortal>;
}
