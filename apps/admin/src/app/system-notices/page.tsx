'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { Megaphone, Plus, Edit2, Trash2, CheckCircle2, X } from 'lucide-react';
import { toast } from 'sonner';
import { formatKstDateTime } from '@/lib/kst';

interface SystemNotice {
  id: string;
  title: string;
  content: string;
  is_active: boolean;
  is_urgent: boolean;
  created_at: any;
}

export default function SystemNoticesAdminPage() {
  const [notices, setNotices] = useState<SystemNotice[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    content: '',
    is_active: true,
    is_urgent: false
  });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const q = query(
      collection(db, 'SystemNotices'),
      orderBy('created_at', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetched: SystemNotice[] = [];
      snapshot.forEach((doc) => {
        fetched.push({ id: doc.id, ...doc.data() } as SystemNotice);
      });
      setNotices(fetched);
      setIsLoading(false);
    }, (error) => {
      console.error('Failed to fetch system notices:', error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const openAddModal = () => {
    setEditingId(null);
    setFormData({ title: '', content: '', is_active: true, is_urgent: false });
    setIsModalOpen(true);
  };

  const openEditModal = (notice: SystemNotice) => {
    setEditingId(notice.id);
    setFormData({
      title: notice.title,
      content: notice.content,
      is_active: notice.is_active,
      is_urgent: notice.is_urgent
    });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`'${title}' 공지사항을 정말 삭제하시겠습니까?`)) return;
    try {
      await deleteDoc(doc(db, 'SystemNotices', id));
      toast.success('공지사항이 삭제되었습니다.');
    } catch (error) {
      console.error(error);
      toast.error('삭제 실패');
    }
  };

  const handleToggleActive = async (id: string, currentStatus: boolean) => {
    try {
      await updateDoc(doc(db, 'SystemNotices', id), { is_active: !currentStatus });
      toast.success(currentStatus ? '공지사항이 숨겨졌습니다.' : '공지사항이 표시됩니다.');
    } catch (error) {
      console.error(error);
      toast.error('상태 변경 실패');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.content.trim()) {
      toast.error('제목과 내용을 모두 입력해주세요.');
      return;
    }
    
    setIsSaving(true);
    try {
      if (editingId) {
        await updateDoc(doc(db, 'SystemNotices', editingId), {
          ...formData
        });
        toast.success('공지사항이 수정되었습니다.');
      } else {
        await addDoc(collection(db, 'SystemNotices'), {
          ...formData,
          created_at: serverTimestamp()
        });
        toast.success('새 공지사항이 등록되었습니다.');
      }
      setIsModalOpen(false);
    } catch (error) {
      console.error(error);
      toast.error('저장에 실패했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-3 bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
            <Megaphone className="w-8 h-8 text-blue-600" />
            시스템 공지사항 관리
          </h1>
          <p className="text-neutral-500 mt-2 font-medium">사용자에게 보여지는 시스템 점검 및 업데이트 공지를 관리합니다.</p>
        </div>
        <button
          onClick={openAddModal}
          className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors shadow-sm"
        >
          <Plus className="w-5 h-5" />
          새 공지 작성
        </button>
      </header>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-sm whitespace-nowrap">
            <thead className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
              <tr>
                <th className="px-6 py-4 font-bold text-neutral-500 w-16">상태</th>
                <th className="px-6 py-4 font-bold text-neutral-500">제목</th>
                <th className="px-6 py-4 font-bold text-neutral-500 w-48">등록일</th>
                <th className="px-6 py-4 font-bold text-neutral-500 text-right w-32">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-neutral-500 animate-pulse">데이터를 불러오는 중입니다...</td>
                </tr>
              ) : notices.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-12 text-center text-neutral-500">등록된 공지사항이 없습니다.</td>
                </tr>
              ) : (
                notices.map((notice) => (
                  <tr key={notice.id} className={`hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors ${!notice.is_active ? 'opacity-60' : ''}`}>
                    <td className="px-6 py-4">
                      <button 
                        onClick={() => handleToggleActive(notice.id, notice.is_active)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors flex items-center gap-1.5 ${
                          notice.is_active 
                            ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800'
                            : 'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700'
                        }`}
                        title="클릭하여 상태 변경"
                      >
                        {notice.is_active ? <CheckCircle2 className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                        {notice.is_active ? '표시 중' : '숨김'}
                      </button>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        {notice.is_urgent && (
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-red-100 text-red-600 rounded">긴급</span>
                        )}
                        <span className="font-semibold text-neutral-900 dark:text-white truncate max-w-[400px]">
                          {notice.title}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-neutral-500">
                      {formatKstDateTime(notice.created_at, 'locale')}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openEditModal(notice)}
                          className="p-2 text-blue-600 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 rounded-lg transition-colors"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(notice.id, notice.title)}
                          className="p-2 text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/30 dark:hover:bg-red-900/50 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Editor Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-2xl rounded-2xl shadow-xl flex flex-col max-h-[90vh] border border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center justify-between p-6 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
              <h3 className="text-xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                {editingId ? <Edit2 className="w-5 h-5 text-blue-500" /> : <Plus className="w-5 h-5 text-blue-500" />}
                {editingId ? '공지사항 수정' : '새 공지사항 작성'}
              </h3>
              <button 
                onClick={() => setIsModalOpen(false)}
                className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 bg-neutral-100 dark:bg-neutral-800 rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleSave} className="flex flex-col flex-1 overflow-hidden">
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
                  onClick={() => setIsModalOpen(false)}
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
      )}

    </main>
  );
}
