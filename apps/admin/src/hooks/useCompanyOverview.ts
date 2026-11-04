"use client";

import { useState, useEffect, useCallback } from 'react';
import { auth } from '@/lib/firebase';
import { CompanyOverviewResponse, AdminNoteItem } from '@/components/companies/overview/overviewTypes';

export function useCompanyOverview(company_code: string) {
  const [data, setData] = useState<CompanyOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOverview = useCallback(async () => {
    if (!company_code) return;
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/admin/companies/${company_code}/overview`, {
        headers: {
          Authorization: token ? `Bearer ${token}` : '',
        },
      });

      if (!res.ok) {
        throw new Error('고객사 360 데이터를 불러오지 못했습니다.');
      }

      const json = await res.json();
      setData(json);
    } catch {
      setError('고객사 개요 정보를 조회하는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [company_code]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const addNote = async (content: string): Promise<boolean> => {
    if (!company_code || !content.trim()) return false;
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/admin/companies/${company_code}/notes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token ? `Bearer ${token}` : '',
        },
        body: JSON.stringify({ content: content.trim() }),
      });

      if (!res.ok) return false;
      const resJson = await res.json();

      setData((prev) => {
        if (!prev) return prev;
        const newNote: AdminNoteItem = {
          id: resJson.id || `local_${Date.now()}`,
          content: content.trim(),
          author_email: auth.currentUser?.email || 'admin',
          author_uid: auth.currentUser?.uid || '',
          created_at: new Date(),
        };
        const currentNotes = prev.notes?.data || [];
        return {
          ...prev,
          notes: {
            ...prev.notes,
            data: [newNote, ...currentNotes],
          },
        };
      });
      return true;
    } catch {
      return false;
    }
  };

  const deleteNote = async (noteId: string): Promise<boolean> => {
    if (!company_code || !noteId) return false;
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/admin/companies/${company_code}/notes?noteId=${noteId}`, {
        method: 'DELETE',
        headers: {
          Authorization: token ? `Bearer ${token}` : '',
        },
      });

      if (!res.ok) return false;

      setData((prev) => {
        if (!prev) return prev;
        const currentNotes = prev.notes?.data || [];
        return {
          ...prev,
          notes: {
            ...prev.notes,
            data: currentNotes.filter((n) => n.id !== noteId),
          },
        };
      });
      return true;
    } catch {
      return false;
    }
  };

  return {
    data,
    loading,
    error,
    refetch: fetchOverview,
    addNote,
    deleteNote,
  };
}
