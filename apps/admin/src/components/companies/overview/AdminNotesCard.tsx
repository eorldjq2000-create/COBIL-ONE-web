"use client";

import React, { useState } from 'react';
import { StickyNote, Send, Trash2, Plus } from 'lucide-react';
import { AdminNoteItem } from './overviewTypes';
import { formatDateSafe } from './overviewUtils';

interface AdminNotesCardProps {
  data?: AdminNoteItem[];
  error?: string;
  onAddNote: (content: string) => Promise<boolean>;
  onDeleteNote: (noteId: string) => Promise<boolean>;
}

export default function AdminNotesCard({ data, error, onAddNote, onDeleteNote }: AdminNotesCardProps) {
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  if (error) {
    return (
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-red-200 dark:border-red-900/50 shadow-sm">
        <h4 className="text-sm font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
          <StickyNote className="w-4 h-4" /> 운영 담당자 메모
        </h4>
        <p className="mt-3 text-xs text-neutral-500">메모를 불러오지 못했습니다.</p>
      </div>
    );
  }

  const notes = data || [];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || submitting) return;
    setSubmitting(true);
    const ok = await onAddNote(content);
    if (ok) setContent('');
    setSubmitting(false);
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    await onDeleteNote(id);
    setDeletingId(null);
  };

  return (
    <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <StickyNote className="w-4 h-4 text-yellow-500" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">운영 담당자 메모</h4>
          </div>
          <span className="text-[11px] text-neutral-400">관리자 전용</span>
        </div>

        <form onSubmit={handleAdd} className="mt-3 flex gap-2">
          <input
            type="text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="특이사항이나 운영 메모를 입력하세요 (최대 1000자)"
            maxLength={1000}
            className="flex-1 px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={!content.trim() || submitting}
            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition-colors shrink-0"
          >
            {submitting ? <Plus className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} 등록
          </button>
        </form>

        <div className="mt-3">
          {notes.length === 0 ? (
            <div className="text-xs text-neutral-400 py-6 text-center bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
              작성된 메모가 없습니다.
            </div>
          ) : (
            <div className="space-y-2 max-h-[170px] overflow-y-auto pr-1">
              {notes.map((note) => (
                <div
                  key={note.id}
                  className="p-2.5 bg-yellow-50/40 dark:bg-yellow-950/20 rounded-lg border border-yellow-200/50 dark:border-yellow-900/30 flex items-start justify-between gap-2"
                >
                  <div className="flex flex-col flex-1">
                    <p className="text-xs text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap break-all">
                      {note.content}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 text-[10px] text-neutral-400">
                      <span>{note.author_email}</span>
                      <span>•</span>
                      <span>{formatDateSafe(note.created_at)}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDelete(note.id)}
                    disabled={deletingId === note.id}
                    className="p-1 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                    title="메모 삭제"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
