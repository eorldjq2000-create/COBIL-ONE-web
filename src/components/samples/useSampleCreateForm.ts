'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { SampleFormData, SampleFormItem } from './types';

export function useSampleCreateForm(onSuccess: () => void, onClose: () => void) {
  const { t } = useLanguage();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');

  const [formData, setFormData] = useState<SampleFormData>({
    client_id: '',
    client_name: '',
    opportunity_id: '',
    opportunity_name: '',
    warehouse_id: 'default',
    due_date: '',
    notes: '',
    items: [{ item_id: '', item_name: '', qty: 1, unit_cost: 0 }],
  });

  const handleAddItem = () => {
    setFormData((prev) => ({
      ...prev,
      items: [...prev.items, { item_id: '', item_name: '', qty: 1, unit_cost: 0 }],
    }));
  };

  const handleRemoveItem = (idx: number) => {
    setFormData((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }));
  };

  const handleItemChange = (idx: number, field: keyof SampleFormItem, val: any) => {
    setFormData((prev) => {
      const next = [...prev.items];
      next[idx] = { ...next[idx], [field]: val };
      return { ...prev, items: next };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.client_name.trim()) {
      setErrorText(t('고객사명을 입력해주세요.'));
      return;
    }
    if (formData.items.length === 0 || !formData.items[0].item_name.trim()) {
      setErrorText(t('모든 품목의 이름과 수량을 올바르게 입력해주세요.'));
      return;
    }

    setIsSubmitting(true);
    setErrorText('');

    try {
      const payload = {
        ...formData,
        client_id: formData.client_id.trim() || `CLI-${Date.now().toString().slice(-6)}`,
        items: formData.items.map((it, idx) => ({
          ...it,
          item_id: it.item_id.trim() || `ITM-${idx + 1}`,
          qty: Number(it.qty) || 1,
          unit_cost: Number(it.unit_cost) || 0,
        })),
      };

      const res = await fetch('/api/sales/samples', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) throw new Error('FAILED');

      onSuccess();
      onClose();
    } catch {
      setErrorText(t('요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    formData,
    setFormData,
    errorText,
    isSubmitting,
    handleAddItem,
    handleRemoveItem,
    handleItemChange,
    handleSubmit,
  };
}
