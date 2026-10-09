'use client';

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import FormBadge from './FormBadge';
import ErrorList from './ErrorList';
import FilingEditorRows from './FilingEditorRows';
import CreateBatchTargets from './CreateBatchTargets';
import BatchActions from './BatchActions';
import { useFilingBatchEditor } from '@/hooks/hr/useFilingBatchEditor';
import { activeLineCount, editableFields, type CandidateItem } from './filingEditor.logic';
import { batchDisplayNo, type EventMark } from './filingBatch.logic';
import type { InsuranceEvent, InsuranceStatus } from '@/lib/hr/insurance/types';

interface FilingBatchEditorProps {
  batchId: string;
  onBackToList: () => void;
  marks?: EventMark[];
  events?: InsuranceEvent[];
  statuses?: InsuranceStatus[];
}

export default function FilingBatchEditor({
  batchId, onBackToList, marks = [], events = [], statuses = [],
}: FilingBatchEditorProps) {
  const { t } = useLanguage();
  const [currentBatchId, setCurrentBatchId] = useState(batchId);
  useEffect(() => { setCurrentBatchId(batchId); }, [batchId]);

  const { batch, form, validation, saving, savedAt, conflict, error, edit, toggleExclude, addTargets, reload } =
    useFilingBatchEditor(currentBatchId);

  const [focusedField, setFocusedField] = useState<{ uid: string; field: string } | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [modalSelected, setModalSelected] = useState<CandidateItem[]>([]);

  if (error && !batch) {
    return (
      <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3 text-xs">
        <button type="button" onClick={onBackToList} className="min-h-[44px] px-3 font-semibold text-blue-600 dark:text-blue-400 hover:underline">
          ← {t('목록으로 돌아가기')}
        </button>
        <div className="p-3 bg-rose-50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300 rounded-xl">
          {t('신고 묶음을 불러오지 못했습니다')} ({error})
        </div>
      </div>
    );
  }
  if (!batch) {
    return <div className="p-8 text-center text-xs text-neutral-400 animate-pulse">{t('신고 묶음 불러오는 중...')}</div>;
  }

  const isReadOnly = batch.status === 'FILED' || batch.status === 'DISCARDED';
  const activeCount = activeLineCount(batch.lines);
  const existingIds = batch.lines.map((l) => l.event_id || l.uid);
  const fields = editableFields(form);

  const handleConfirmAdd = async () => {
    if (modalSelected.length === 0) return;
    await addTargets(modalSelected.map((s) => s.key));
    setModalSelected([]);
    setAddModalOpen(false);
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Top Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={onBackToList} className="min-h-[44px] px-2.5 font-bold text-neutral-600 dark:text-neutral-300 inline-flex items-center gap-1">
            ← {t('목록')}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-bold text-neutral-900 dark:text-white">{batchDisplayNo(batch)}</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">{batch.kind} · {batch.agency}</span>
            <span className="text-neutral-500 font-medium">{activeCount}{t('명')}</span>
            <FormBadge verified={form?.verified ?? false} />
          </div>
        </div>

        <div className="flex items-center gap-2">
          {saving && <span className="text-blue-600 animate-pulse">{t('저장 중...')}</span>}
          {!saving && savedAt && <span className="text-neutral-400">{t('저장됨')} {savedAt}</span>}
          {!isReadOnly && (
            <button
              type="button" onClick={() => { setModalSelected([]); setAddModalOpen(true); }}
              className="min-h-[44px] px-3 font-semibold rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200"
            >
              + {t('대상 추가')}
            </button>
          )}
        </div>
      </div>

      {/* Returned Banner via BatchActions */}
      <BatchActions batch={batch} onReload={reload} onNavigateBatch={setCurrentBatchId} placement="banner" />

      {/* Conflict Banner */}
      {conflict && (
        <div className="flex items-center justify-between p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200">
          <span>⚠️ {t('다른 곳에서 바뀌었습니다')}</span>
          <button type="button" onClick={reload} className="min-h-[44px] px-3 font-bold bg-white dark:bg-neutral-900 border border-amber-300 rounded-lg hover:underline">
            {t('새로 불러오기')}
          </button>
        </div>
      )}

      {/* Error & Warning List */}
      {validation && (
        <ErrorList errors={validation.errors} warnings={validation.warnings} onFocusField={(uid, field) => setFocusedField({ uid, field })} />
      )}

      {/* Rows Table / Mobile Cards */}
      {batch.lines.length === 0 ? (
        <div className="py-12 text-center text-neutral-400 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">
          {t('대상이 없습니다 — [대상 추가]')}
        </div>
      ) : (
        <FilingEditorRows
          lines={batch.lines}
          editableFields={fields}
          errors={validation?.errors ?? []}
          readOnly={isReadOnly}
          onEdit={edit}
          onToggleExclude={toggleExclude}
          focusedField={focusedField}
        />
      )}

      {/* Fixed Bottom Bar */}
      <div className={`sticky bottom-0 z-20 p-4 rounded-2xl shadow-lg flex flex-wrap items-center justify-between gap-3
        bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md border border-neutral-200 dark:border-neutral-800`}>
        <div className="space-y-0.5">
          {activeCount > 0 && (
            <div className="font-bold text-neutral-800 dark:text-neutral-200">
              {t('다음 단계에서 주민등록번호 {n}명분을 입력합니다').replace('{n}', String(activeCount))}
            </div>
          )}
          <div className="text-[11px] text-neutral-400">
            {t('주민등록번호는 파일을 만들 때 입력합니다(코빌원에 저장하지 않음).')}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <BatchActions batch={batch} onReload={reload} onNavigateBatch={setCurrentBatchId} placement="buttons" />
          <button
            type="button" disabled title={t('주민등록번호 입력 단계는 준비 중입니다')}
            className="min-h-[44px] px-5 bg-neutral-300 dark:bg-neutral-800 text-neutral-500 font-bold rounded-xl cursor-not-allowed opacity-60"
          >
            {t('파일 만들기')}
          </button>
        </div>
      </div>

      {/* Add Targets Modal */}
      {addModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4">
            <div className={`w-full h-full sm:h-auto sm:max-h-[85vh] sm:max-w-xl sm:rounded-2xl flex flex-col overflow-hidden text-xs
              bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800`}>
              <div className="flex items-center justify-between p-4 border-b border-neutral-100 dark:border-neutral-800">
                <h3 className="font-bold text-sm text-neutral-800 dark:text-neutral-200">{t('대상 추가')}</h3>
                <button
                  type="button" onClick={() => setAddModalOpen(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-400 hover:text-neutral-600"
                >
                  ✕
                </button>
              </div>
              <div className="p-4 overflow-y-auto flex-1">
                <CreateBatchTargets
                  kind={batch.kind} agency={batch.agency} period={batch.period || undefined}
                  marks={marks} events={events} statuses={statuses} existingIds={existingIds}
                  selected={modalSelected} onSelectionChange={setModalSelected}
                />
              </div>
              <div className="p-4 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-end gap-2 bg-neutral-50/50 dark:bg-neutral-900/50">
                <button type="button" onClick={() => setAddModalOpen(false)} className="min-h-[44px] px-4 font-semibold text-neutral-600 hover:text-neutral-800">
                  {t('취소')}
                </button>
                <button
                  type="button" disabled={modalSelected.length === 0} onClick={handleConfirmAdd}
                  className="min-h-[44px] px-5 bg-blue-600 text-white font-bold rounded-xl disabled:opacity-40"
                >
                  {t('선택 추가')} ({modalSelected.length})
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
