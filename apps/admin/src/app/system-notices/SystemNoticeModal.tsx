'use client';

import { Plus, Edit2, X } from 'lucide-react';
import { SystemNoticeFormData } from './systemNoticeTypes';

interface SystemNoticeModalProps {
  isOpen: boolean;
  editingId: string | null;
  formData: SystemNoticeFormData;
  setFormData: (data: SystemNoticeFormData) => void;
  isSaving: boolean;
  onClose: () => void;
  onSave: (e: React.FormEvent) => void;
}

export function SystemNoticeModal({
  isOpen,
  editingId,
  formData,
  setFormData,
  isSaving,
  onClose,
  onSave,
}: SystemNoticeModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-2xl rounded-2xl shadow-xl flex flex-col max-h-[90vh] border border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center justify-between p-6 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <h3 className="text-xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            {editingId ? <Edit2 className="w-5 h-5 text-blue-500" /> : <Plus className="w-5 h-5 text-blue-500" />}
            {editingId ? '공지사항 수정' : '새 공지사항 작성'}
          </h3>
          <button 
            onClick={onClose}
            className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 bg-neutral-100 dark:bg-neutral-800 rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSave} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-6 overflow-y-auto space-y-6 flex-1">
            <div className="flex gap-6">
              <label htmlFor="notice-is-active" className="flex items-center gap-2 cursor-pointer">
                <input 
                  id="notice-is-active"
                  type="checkbox" 
                  checked={formData.is_active}
                  onChange={(e) => setFormData({...formData, is_active: e.target.checked})}
                  className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                />
                <span className="font-medium text-sm text-neutral-700 dark:text-neutral-300">사용자에게 표시</span>
              </label>
              <label htmlFor="notice-is-urgent" className="flex items-center gap-2 cursor-pointer">
                <input 
                  id="notice-is-urgent"
                  type="checkbox" 
                  checked={formData.is_urgent}
                  onChange={(e) => setFormData({...formData, is_urgent: e.target.checked})}
                  className="w-4 h-4 rounded text-red-600 focus:ring-red-500"
                />
                <span className="font-medium text-sm text-red-600 dark:text-red-400">긴급 공지로 표시</span>
              </label>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="notice-title" className="text-sm font-bold text-neutral-700 dark:text-neutral-300">제목</label>
              <input
                id="notice-title"
                type="text"
                required
                value={formData.title}
                onChange={(e) => setFormData({...formData, title: e.target.value})}
                placeholder="공지사항 제목을 입력하세요"
                className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              />
            </div>

            <div className="space-y-1.5 flex flex-col h-[300px]">
              <label htmlFor="notice-content" className="text-sm font-bold text-neutral-700 dark:text-neutral-300">내용</label>
              <textarea
                id="notice-content"
                required
                value={formData.content}
                onChange={(e) => setFormData({...formData, content: e.target.value})}
                placeholder="공지사항 내용을 상세히 작성해주세요."
                className="w-full flex-1 px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow resize-none"
              />
            </div>
          </div>

          <div className="p-6 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 shrink-0 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2.5 font-bold text-neutral-600 dark:text-neutral-400 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              {isSaving ? '저장 중...' : '저장하기'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
