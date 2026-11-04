'use client';

import React, { useState } from 'react';
import { Upload, X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { ALLOWED_MIME_MAP, MAX_DOC_FILE_BYTES } from '@/lib/docs/docConstants';
import { DocFolder } from '@/lib/docs/docTypes';
import { formatBytes } from './docUiTypes';

interface DocUploadModalProps {
  folders: DocFolder[];
  defaultFolderId?: string;
  docId?: string;
  onClose: () => void;
  onSuccess: () => void;
}

export default function DocUploadModal({
  folders, defaultFolderId, docId, onClose, onSuccess,
}: DocUploadModalProps) {
  const { t } = useLanguage();
  const [folderId, setFolderId] = useState(defaultFolderId || folders[0]?.id || '');
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [tags, setTags] = useState('');
  const [description, setDescription] = useState('');
  const [aiIndexable, setAiIndexable] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (selected.size > MAX_DOC_FILE_BYTES) {
      setErrorMsg(t('파일 크기가 50MB를 초과했습니다.'));
      return;
    }
    setFile(selected);
    setErrorMsg(null);
    if (!title) setTitle(selected.name.replace(/\.[^/.]+$/, ''));
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !folderId || !title.trim()) return;
    const mime = file.type || 'application/octet-stream';
    if (!ALLOWED_MIME_MAP[mime]) {
      setErrorMsg(t('지원되지 않는 파일 형식입니다.'));
      return;
    }
    setIsUploading(true);
    setErrorMsg(null);

    try {
      const intentRes = await fetch('/api/docs/upload-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folder_id: folderId, title: title.trim(), file_name: file.name,
          mime, size_bytes: file.size, doc_id: docId || undefined,
          idempotency_key: crypto.randomUUID(),
        }),
      });
      if (!intentRes.ok) throw new Error('INTENT_FAILED');
      const { doc_id: targetDocId, version, upload_url } = await intentRes.json();

      const uploadRes = await fetch(upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': mime, 'Content-Length': String(file.size) },
        body: file,
      });
      if (!uploadRes.ok) throw new Error('R2_UPLOAD_FAILED');

      const commitRes = await fetch(`/api/docs/${targetDocId}/versions/${version}/commit`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}),
      });
      if (!commitRes.ok) throw new Error('COMMIT_FAILED');

      if (description || tags || aiIndexable) {
        const tagList = tags.split(',').map((s) => s.trim()).filter(Boolean);
        await fetch(`/api/docs/${targetDocId}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ description, tags: tagList, ai_indexable: aiIndexable }),
        });
      }
      onSuccess();
    } catch {
      setErrorMsg(t('업로드 중 오류가 발생했습니다.'));
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <ModalPortal>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100 dark:border-neutral-800">
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <Upload className="w-4 h-4 text-indigo-600" />
              {docId ? t('새 버전 올리기') : t('문서 올리기')}
            </h3>
            <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleUpload} className="p-5 space-y-3.5 text-xs">
            {errorMsg && <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-lg">{errorMsg}</div>}
            {!docId && (
              <div>
                <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('폴더')}</label>
                <select value={folderId} onChange={(e) => setFolderId(e.target.value)} className="w-full px-3 py-1.5 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg">
                  {folders.map((f) => (<option key={f.id} value={f.id}>{f.name}</option>))}
                </select>
              </div>
            )}
            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('파일')}</label>
              <input type="file" onChange={handleFileChange} className="w-full text-xs text-neutral-600 dark:text-neutral-400 file:mr-3 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-neutral-100 dark:file:bg-neutral-800" />
              {file && <p className="mt-1 text-[11px] text-neutral-500">{file.name} ({formatBytes(file.size)})</p>}
            </div>
            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('제목')}</label>
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} required className="w-full px-3 py-1.5 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg" />
            </div>
            {!docId && (
              <>
                <div>
                  <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('태그')}</label>
                  <input type="text" value={tags} onChange={(e) => setTags(e.target.value)} placeholder={t('쉼표(,)로 구분')} className="w-full px-3 py-1.5 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('설명')}</label>
                  <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className="w-full px-3 py-1.5 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg" />
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <input type="checkbox" id="ai_indexable" checked={aiIndexable} onChange={(e) => setAiIndexable(e.target.checked)} className="rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500" />
                  <label htmlFor="ai_indexable" className="text-neutral-700 dark:text-neutral-300">{t('AI 문서 검색에 포함(준비 중)')}</label>
                </div>
              </>
            )}
            <p className="text-[11px] text-neutral-400">{t('50MB 이하 · PDF/이미지/오피스/한글')}</p>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
              <button type="button" onClick={onClose} disabled={isUploading} className="px-3 py-1.5 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 rounded-lg">{t('취소')}</button>
              <button type="submit" disabled={!file || !title.trim() || isUploading} className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold rounded-lg shadow-xs transition">
                {isUploading ? t('업로드 중...') : t('올리기')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
