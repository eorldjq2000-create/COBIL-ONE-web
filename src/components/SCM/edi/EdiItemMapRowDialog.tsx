'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { X, Search } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { validateSku, itemLabel, type EdiItemMapEntry } from './ediItemMap.logic';
import type { Item } from '@/hooks/masterItems/masterItemsFetcher';

interface EdiItemMapRowDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (sku: string, input: { item_id: string; uom?: string; active?: boolean }) => Promise<{ ok: boolean; error?: string }>;
  initialRow?: EdiItemMapEntry | null;
  items: Item[];
  isSaving: boolean;
}

export default function EdiItemMapRowDialog({
  isOpen,
  onClose,
  onSave,
  initialRow,
  items,
  isSaving,
}: EdiItemMapRowDialogProps) {
  const { t } = useLanguage();
  const [partnerSku, setPartnerSku] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [uom, setUom] = useState('EA');
  const [active, setActive] = useState(true);
  const [itemSearch, setItemSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isEdit = Boolean(initialRow);

  useEffect(() => {
    if (initialRow) {
      setPartnerSku(initialRow.partner_sku || '');
      setSelectedItemId(initialRow.item_id || '');
      setUom(initialRow.uom || 'EA');
      setActive(initialRow.active !== false);
    } else {
      setPartnerSku('');
      setSelectedItemId('');
      setUom('EA');
      setActive(true);
    }
    setItemSearch('');
    setErrorMsg(null);
  }, [initialRow, isOpen]);

  const filteredItems = useMemo(() => {
    if (!itemSearch.trim()) return items.slice(0, 50);
    const q = itemSearch.trim().toLowerCase();
    return items.filter((it) => it.item_name.toLowerCase().includes(q) || it.sku_code.toLowerCase().includes(q)).slice(0, 50);
  }, [items, itemSearch]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateSku(partnerSku)) {
      setErrorMsg(t('거래처 품번 형식이 맞지 않습니다'));
      return;
    }
    if (!selectedItemId) {
      setErrorMsg(t('우리 품목을 선택하세요'));
      return;
    }
    setErrorMsg(null);
    const res = await onSave(partnerSku, { item_id: selectedItemId, uom: uom.trim() || 'EA', active });
    if (res.ok) onClose();
    else setErrorMsg(res.error || t('저장에 실패했습니다'));
  };

  const handleSelectItem = (it: Item) => {
    setSelectedItemId(it.id);
    if (!uom || uom === 'EA') setUom(it.unit || 'EA');
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm">
        <div className="w-full h-full sm:h-auto sm:max-w-lg bg-white dark:bg-zinc-900 sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xl flex flex-col max-h-[90vh]">
          <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800">
            <h3 className="text-base font-bold text-zinc-900 dark:text-white">
              {isEdit ? t('대응표 줄 편집') : t('대응표 줄 추가')}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {errorMsg && (
              <div className="p-3 text-xs rounded-lg bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('거래처 품번')}</label>
              <input
                type="text"
                disabled={isEdit || isSaving}
                value={partnerSku}
                onChange={(e) => setPartnerSku(e.target.value)}
                placeholder={t('최대 48자')}
                className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 disabled:opacity-50"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('우리 품목 선택')}</label>
              <div className="relative mt-1">
                <Search className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                <input
                  type="text"
                  value={itemSearch}
                  onChange={(e) => setItemSearch(e.target.value)}
                  placeholder={t('품목명 또는 품목코드로 검색')}
                  className="w-full pl-9 pr-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800"
                />
              </div>
              <div className="mt-2 max-h-36 overflow-y-auto border border-zinc-200 dark:border-zinc-800 rounded-lg divide-y divide-zinc-100 dark:divide-zinc-800">
                {filteredItems.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => handleSelectItem(it)}
                    className={`w-full text-left px-3 py-2 text-xs flex justify-between items-center min-h-[38px] hover:bg-zinc-50 dark:hover:bg-zinc-800 ${
                      selectedItemId === it.id ? 'bg-indigo-50 dark:bg-indigo-950/40 font-bold text-indigo-600' : ''
                    }`}
                  >
                    <span>{itemLabel(it)}</span>
                    <span className="text-zinc-400">{it.unit}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('단위')}</label>
                <input
                  type="text"
                  value={uom}
                  onChange={(e) => setUom(e.target.value)}
                  placeholder="EA"
                  className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800"
                />
              </div>

              <div className="flex items-center gap-2 pt-6">
                <input
                  type="checkbox"
                  id="row_active"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 text-indigo-600 rounded"
                />
                <label htmlFor="row_active" className="text-sm font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  {t('사용')}
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 min-h-[44px] text-sm font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
              >
                {t('저장')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
