'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Client } from './types';

interface Params {
  company_code?: string | null; apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  clearOcrPreview: () => void;
}
export function useClientMutations({ clearOcrPreview }: Params) {
  const { t } = useLanguage();
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newContact, setNewContact] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newWarehouseIds, setNewWarehouseIds] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editContact, setEditContact] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editWarehouseIds, setEditWarehouseIds] = useState<string[]>([]);
  const pending = async (..._args: unknown[]) => { toast.info(t('기존 거래처 양식은 준비 중입니다. 거래처 관리에서 등록·수정하세요.')); };
  const handleAddClient = async (event: React.FormEvent) => { event.preventDefault(); await pending(); };
  return {
    isAdding, setIsAdding, isSubmitting: false, newName, setNewName, newContact, setNewContact,
    newEmail, setNewEmail, newWarehouseIds, setNewWarehouseIds, editingId, setEditingId, editName, setEditName,
    editContact, setEditContact, editEmail, setEditEmail, editWarehouseIds, setEditWarehouseIds,
    handleAddClient, handleToggleAdding: () => { clearOcrPreview(); setIsAdding(previous => !previous); },
    handleDeleteClient: pending, startEdit: (_client: Client) => { void pending(); }, saveEdit: pending,
  };
}
