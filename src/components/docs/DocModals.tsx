'use client';

import type { FolderRow, DocModal } from './docV2Types';
import DocNewFolderModal from './DocNewFolderModal';
import DocEditModal from './DocEditModal';
import DocCreateModal from './DocCreateModal';
import DocVersionModal from './DocVersionModal';

interface Props {
  activeModal: DocModal; folders: FolderRow[]; setActiveModal: (modal: DocModal) => void; onSuccess: () => void;
}
export default function DocModals({ activeModal, folders, setActiveModal, onSuccess }: Props) {
  if (!activeModal) return null;
  const close = () => setActiveModal(null);
  if (activeModal.type === 'NEW_FOLDER') return <DocNewFolderModal folders={folders} defaultParentId={activeModal.parentId} onClose={close} onSuccess={onSuccess} />;
  if (activeModal.type === 'CREATE_DOC') return <DocCreateModal folders={folders} onClose={close} onSuccess={onSuccess} />;
  if (activeModal.type === 'EDIT_DOC') return <DocEditModal doc={activeModal.doc} onClose={close} onSuccess={onSuccess} />;
  return <DocVersionModal doc={activeModal.doc} onClose={close} />;
}
