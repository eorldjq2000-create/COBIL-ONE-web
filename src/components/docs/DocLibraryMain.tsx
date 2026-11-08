'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import { useDocLibrary } from './useDocLibrary';
import DocList from './DocList';
import DocFolderTree from './DocFolderTree';
import DocModals from './DocModals';

function LibraryContent() {
  const { t } = useLanguage();
  const state = useDocLibrary();
  return <main className="p-6 max-w-7xl mx-auto space-y-4">
    <h1 className="text-xl font-bold">{t('사내 문서함')}</h1>
    <V2LoadState loading={state.isLoading} error={state.error} retry={state.refresh} />
    {state.actionError && <p role="alert">{t('문서 상태 변경에 실패했습니다.')}</p>}
    <div className="flex flex-wrap gap-3">
      <button onClick={() => state.setActiveModal({ type: 'NEW_FOLDER', parentId: state.selectedFolderId })}>{t('새 폴더')}</button>
      <button disabled={state.folders.length === 0} onClick={() => state.setActiveModal({ type: 'CREATE_DOC' })}>{t('문서 등록')}</button>
      <button disabled>{t('파일 올리기')} · {t('준비 중')}</button>
      <button disabled>{t('문서 연결')} · {t('준비 중')}</button>
    </div>
    <p>{t('파일 업로드·내려받기·문서 연결·용량·태그·보존 설정은 준비 중입니다.')}</p>
    <label>{t('문서 제목 검색')}<input value={state.searchQuery} onChange={event => state.setSearchQuery(event.target.value)} className="border p-2" /></label>
    <label>{t('문서 상태')}<select value={state.statusFilter} onChange={event => state.setStatusFilter(event.target.value)} className="border p-2">
      <option value="ACTIVE">{t('사용 중')}</option><option value="ARCHIVED">{t('보관됨')}</option>
    </select></label>
    <div className="grid md:grid-cols-[220px_1fr] gap-4">
      <DocFolderTree folders={state.folders} selectedFolderId={state.selectedFolderId} onSelectFolder={state.setSelectedFolderId} />
      <DocList documents={state.documents} saving={state.saving}
        onEditDoc={doc => state.setActiveModal({ type: 'EDIT_DOC', doc })}
        onOpenHistory={doc => state.setActiveModal({ type: 'VERSION_HISTORY', doc })}
        onToggleArchive={state.toggleArchive} onDeleteDoc={state.deleteDoc} />
    </div>
    <DocModals activeModal={state.activeModal} folders={state.folders} setActiveModal={state.setActiveModal} onSuccess={async () => {
      state.setActiveModal(null); await state.refresh();
    }} />
  </main>;
}
export default function DocLibraryMain() {
  return <CollaborationV2Provider><LibraryContent /></CollaborationV2Provider>;
}
