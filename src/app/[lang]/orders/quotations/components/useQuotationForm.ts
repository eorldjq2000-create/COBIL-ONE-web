'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { toKstDateString } from '@/lib/kst';
import { useQuotationCatalog } from '../../estimates/components/useQuotationCatalog';
import { useQuotationDraft } from '../../estimates/components/useQuotationDraft';
import type { QuotationClient, QuotationMasterItem } from './useQuotations';

export interface QuotationFormItem { item_id: string; qty: string; unit_price: string }
export interface QuotationHeader { clientId: string; quotationDate: string; validUntil: string }

const emptyItem = (): QuotationFormItem => ({ item_id: '', qty: '', unit_price: '' });
const initialHeader = (): QuotationHeader => ({ clientId: '', quotationDate: toKstDateString(), validUntil: '' });

export function useQuotationForm(clients: QuotationClient[], masterItems: QuotationMasterItem[], onSaved: () => void) {
  const { t } = useLanguage();
  const { context } = useQuotationCatalog();
  const writer = useQuotationDraft(context);
  const [header, setHeader] = useState<QuotationHeader>(initialHeader);
  const [items, setItems] = useState<QuotationFormItem[]>([emptyItem()]);
  const setField = <K extends keyof QuotationHeader>(key: K, value: QuotationHeader[K]) =>
    setHeader(prev => ({ ...prev, [key]: value }));
  const selectClient = (id: string) => setField('clientId', id);
  const selectMasterItem = (index: number, id: string) =>
    setItems(prev => prev.map((item, i) => i === index ? { ...item, item_id: id } : item));
  const addItem = () => setItems(prev => [...prev, emptyItem()]);
  const removeItem = (index: number) => setItems(prev => prev.filter((_, i) => i !== index));
  const changeItem = (index: number, field: keyof QuotationFormItem, value: string) =>
    setItems(prev => prev.map((item, i) => i === index ? { ...item, [field]: value } : item));
  const selectionsValid = clients.some(client => client.id === header.clientId) &&
    items.length > 0 && items.every(item => masterItems.some(master => master.id === item.item_id) &&
      /^\d{1,14}(\.\d{1,6})?$/.test(item.qty) && /[1-9]/.test(item.qty) &&
      /^\d{1,16}(\.\d{1,4})?$/.test(item.unit_price));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectionsValid) { toast.error(t('거래처와 품목·수량·단가를 선택하세요.')); return; }
    try {
      await writer.save({
        party_id: header.clientId, quotation_date: header.quotationDate,
        valid_until: header.validUntil === '' ? null : header.validUntil,
        lines: items.map(item => ({ item_id: item.item_id, quantity: item.qty, unit_price: item.unit_price })),
      });
      toast.success(t('견적서와 품목이 저장되었습니다.'));
      setHeader(initialHeader());
      setItems([emptyItem()]);
      onSaved();
    } catch {
      toast.error(t('저장하지 못했습니다. 입력을 확인하거나 같은 내용으로 다시 시도하세요.'));
    }
  };
  return {
    header, setField, selectClient, items, selectMasterItem, addItem, removeItem, changeItem,
    submit, saving: writer.saving, pending: writer.pending, selectionsValid,
  };
}
export type QuotationFormState = ReturnType<typeof useQuotationForm>;
