'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2Mutate } from '@/lib/v2/client';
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
      await v2Mutate('/api/v2/r/sample-requests', {
        method: 'POST',
        body: JSON.stringify({
          party_id: formData.client_id || '00000000-0000-4000-8000-000000000000',
          item_id: formData.items[0]?.item_id || '00000000-0000-4000-8000-000000000000',
          quantity: String(formData.items[0]?.qty || 1),
          requested_on: formData.due_date || new Date().toISOString().slice(0, 10),
          memo: formData.notes || null,
        }),
      });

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
