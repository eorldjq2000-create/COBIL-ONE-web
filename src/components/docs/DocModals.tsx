'use client';

import React from 'react';
import { DocFolder, DocumentItem } from '@/lib/docs/docTypes';
import { ActiveModal } from './docUiTypes';
import DocUploadModal from './DocUploadModal';
import DocNewFolderModal from './DocNewFolderModal';
import DocVersionModal from './DocVersionModal';
import DocLinkModal from './DocLinkModal';
import DocEditModal from './DocEditModal';

interface DocModalsProps {
  activeModal: ActiveModal;
  folders: DocFolder[];
  canWrite: boolean;
  downloadDoc: (doc: DocumentItem, v?: number) => Promise<void>;
  setActiveModal: (m: ActiveModal) => void;
  onSuccess: () => void;
}

export default function DocModals({
  activeModal,
  folders,
  canWrite,
  downloadDoc,
  setActiveModal,
  onSuccess,
}: DocModalsProps) {
  if (!activeModal) return null;

  return (
    <>
      {activeModal.type === 'UPLOAD' && (
        <DocUploadModal
          folders={folders}
          defaultFolderId={activeModal.defaultFolderId}
          docId={activeModal.docId}
          onClose={() => setActiveModal(null)}
          onSuccess={onSuccess}
        />
      )}
      {activeModal.type === 'NEW_FOLDER' && (
        <DocNewFolderModal
          folders={folders}
          defaultParentId={activeModal.parentId}
          onClose={() => setActiveModal(null)}
          onSuccess={onSuccess}
        />
      )}
      {activeModal.type === 'LINK' && (
        <DocLinkModal
          folders={folders}
          defaultFolderId={activeModal.folderId}
          onClose={() => setActiveModal(null)}
          onSuccess={onSuccess}
        />
      )}
      {activeModal.type === 'VERSION_HISTORY' && (
        <DocVersionModal
          doc={activeModal.doc}
          canWrite={canWrite}
          onClose={() => setActiveModal(null)}
          onDownloadVersion={(v) => downloadDoc(activeModal.doc, v)}
          onNewVersion={() =>
            setActiveModal({
              type: 'UPLOAD',
              docId: activeModal.doc.id,
              defaultFolderId: activeModal.doc.folder_id,
            })
          }
        />
      )}
      {activeModal.type === 'EDIT_DOC' && (
        <DocEditModal
          doc={activeModal.doc}
          onClose={() => setActiveModal(null)}
          onSuccess={onSuccess}
        />
      )}
    </>
  );
}
