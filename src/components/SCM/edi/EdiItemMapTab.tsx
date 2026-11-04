'use client';

import React, { useState, useMemo } from 'react';
import { Plus, Download, Upload, Search, Trash2, Edit2, Package } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useEdiItemMap } from '@/hooks/scm/useEdiItemMap';
import { filterRows, type EdiItemMapEntry } from './ediItemMap.logic';
import { downloadItemMapTemplate } from './exportItemMapTemplate';
import EdiItemMapRowDialog from './EdiItemMapRowDialog';
import EdiItemMapImport from './EdiItemMapImport';
import { useConfirm } from '@/components/common/confirm/useConfirm';

export default function EdiItemMapTab({ partnerId, canEdit }: { partnerId: string; canEdit: boolean }) {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const {
    items, itemMap, isLoading, isActionLoading, saveLine, deleteLine,
    previewResult, isImporting, previewImport, commitImport, resetImport,
  } = useEdiItemMap(partnerId);

  const [search, setSearch] = useState('');
  const [rowDialogOpen, setRowDialogOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<EdiItemMapEntry | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);

  const filteredRows = useMemo(() => filterRows(itemMap, search), [itemMap, search]);

  const handleOpenCreate = () => { setEditingRow(null); setRowDialogOpen(true); };
  const handleOpenEdit = (r: EdiItemMapEntry) => { setEditingRow(r); setRowDialogOpen(true); };
  const handleDelete = async (sku: string) => {
    if (await confirm({ message: t('정말 삭제하시겠습니까?'), danger: true })) await deleteLine(sku);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-zinc-900 dark:text-white">{t('품번 대응표')}</span>
          <span className="text-xs px-2 py-0.5 rounded-full font-mono bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
            {new Intl.NumberFormat('ko-KR').format(itemMap.length)} / 5,000
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={downloadItemMapTemplate}
            className="flex items-center gap-1.5 px-3 py-2 min-h-[44px] text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50"
          >
            <Download className="w-3.5 h-3.5" />{t('엑셀 양식')}
          </button>

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setImportDialogOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 min-h-[44px] text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50"
              >
                <Upload className="w-3.5 h-3.5" />{t('엑셀 가져오기')}
              </button>
              <button
                type="button"
                onClick={handleOpenCreate}
                className="flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                <Plus className="w-4 h-4" />{t('줄 추가')}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('검색어를 입력하세요')}
          className="w-full pl-9 pr-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800"
        />
      </div>

      {!isLoading && itemMap.length === 0 ? (
        <div className="text-center py-12 px-4 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/50 dark:bg-zinc-900/50 space-y-3">
          <Package className="w-10 h-10 mx-auto text-zinc-400" />
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
            {t('대응표가 비어 있습니다. 거래처 품번과 우리 품목을 연결해야 발주를 수주로 바꿀 수 있습니다')}
          </p>
          {canEdit && (
            <button
              type="button"
              onClick={() => setImportDialogOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              <Upload className="w-3.5 h-3.5" />{t('엑셀 가져오기')}
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="hidden md:block">
            <div className="overflow-x-auto"><table className="w-full text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="py-2.5 px-3 text-left">{t('거래처 품번')}</th>
                  <th className="py-2.5 px-3 text-left">{t('우리 품목코드 / 품목명')}</th>
                  <th className="py-2.5 px-3 text-center">{t('단위')}</th>
                  <th className="py-2.5 px-3 text-center">{t('사용')}</th>
                  {canEdit && <th className="py-2.5 px-3 text-right">{t('관리')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filteredRows.map((r) => (
                  <tr key={r.partner_sku} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/40">
                    <td className="py-2.5 px-3 font-mono font-medium">{r.partner_sku}</td>
                    <td className="py-2.5 px-3">
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">{r.sku_code || '—'}</span>
                      {r.item_name && <span className="ml-2 text-zinc-500">({r.item_name})</span>}
                    </td>
                    <td className="py-2.5 px-3 text-center">{r.uom || 'EA'}</td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${r.active !== false ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-500'}`}>
                        {r.active !== false ? t('사용') : t('미사용')}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" onClick={() => handleOpenEdit(r)} className="p-1.5 min-h-[38px] min-w-[38px] flex items-center justify-center rounded text-zinc-600 hover:bg-zinc-100">
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => handleDelete(r.partner_sku)} className="p-1.5 min-h-[38px] min-w-[38px] flex items-center justify-center rounded text-red-600 hover:bg-red-50">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>

          <div className="md:hidden divide-y divide-zinc-100 dark:divide-zinc-800">
            {filteredRows.map((r) => (
              <div key={r.partner_sku} className="p-3 bg-white dark:bg-zinc-900 text-xs space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="font-mono font-bold text-zinc-900 dark:text-white">{r.partner_sku}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${r.active !== false ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-500'}`}>
                    {r.active !== false ? t('사용') : t('미사용')}
                  </span>
                </div>
                <div className="text-zinc-600 dark:text-zinc-300">{r.sku_code} {r.item_name ? `(${r.item_name})` : ''} · {r.uom || 'EA'}</div>
                {canEdit && (
                  <div className="flex justify-end gap-2 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                    <button type="button" onClick={() => handleOpenEdit(r)} className="px-2.5 py-1 min-h-[44px] flex items-center text-zinc-600 dark:text-zinc-300">
                      <Edit2 className="w-3.5 h-3.5 mr-1" />{t('수정')}
                    </button>
                    <button type="button" onClick={() => handleDelete(r.partner_sku)} className="px-2.5 py-1 min-h-[44px] flex items-center text-red-600">
                      <Trash2 className="w-3.5 h-3.5 mr-1" />{t('삭제')}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <EdiItemMapRowDialog
        isOpen={rowDialogOpen}
        onClose={() => setRowDialogOpen(false)}
        onSave={saveLine}
        initialRow={editingRow}
        items={items}
        isSaving={isActionLoading}
      />

      <EdiItemMapImport
        isOpen={importDialogOpen}
        onClose={() => setImportDialogOpen(false)}
        previewResult={previewResult}
        isImporting={isImporting}
        onPreview={previewImport}
        onCommit={commitImport}
        onReset={resetImport}
      />
    </div>
  );
}
