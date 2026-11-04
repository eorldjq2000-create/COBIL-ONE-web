'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { Megaphone, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { SystemNotice, SystemNoticeFormData } from './systemNoticeTypes';
import { SystemNoticeModal } from './SystemNoticeModal';
import { SystemNoticesTable } from './SystemNoticesTable';

export default function SystemNoticesAdminPage() {
  const [notices, setNotices] = useState<SystemNotice[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<SystemNoticeFormData>({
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
      snapshot.forEach((d) => {
        fetched.push({ id: d.id, ...d.data() } as SystemNotice);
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

      <SystemNoticesTable
        notices={notices}
        isLoading={isLoading}
        onToggleActive={handleToggleActive}
        onEdit={openEditModal}
        onDelete={handleDelete}
      />

      <SystemNoticeModal
        isOpen={isModalOpen}
        editingId={editingId}
        formData={formData}
        setFormData={setFormData}
        isSaving={isSaving}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSave}
      />
    </main>
  );
}
