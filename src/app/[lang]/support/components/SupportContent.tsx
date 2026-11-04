'use client';

import React, { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, addDoc, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { HeadphonesIcon, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/common/confirm/useConfirm';
import { useLanguage } from "@/contexts/LanguageContext";
import SupportTicketModal from '@/components/support/SupportTicketModal';
import SupportTicketCard from '@/components/support/SupportTicketCard';

export default function SupportContent() {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const { appUser } = useAuth();
  const [tickets, setTickets] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!appUser?.uid) return;

    const q = query(
      collection(db, 'SupportTickets'),
      where('uid', '==', appUser.uid)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetched: any[] = [];
      snapshot.forEach((doc) => {
        fetched.push({ id: doc.id, ...doc.data() });
      });
      
      // 복합 인덱스 오류를 피하기 위해 클라이언트(메모리)에서 정렬
      fetched.sort((a, b) => {
        const timeA = a.created_at?.seconds ? a.created_at.seconds * 1000 : Date.now();
        const timeB = b.created_at?.seconds ? b.created_at.seconds * 1000 : Date.now();
        return timeB - timeA; // 내림차순
      });

      setTickets(fetched);
      setIsLoading(false);
    }, (error) => {
      console.error('Failed to fetch tickets:', error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [appUser]);

  const handleSubmit = async () => {
    if (!title.trim() || !content.trim()) {
      toast.error('제목과 내용을 모두 입력해주세요.');
      return;
    }

    setIsSubmitting(true);
    try {
      await addDoc(collection(db, 'SupportTickets'), {
        uid: appUser?.uid,
        email: appUser?.email,
        company_code: appUser?.company_code || null,
        company_name: appUser?.company_name || null,
        user_name: appUser?.user_name,
        title,
        content,
        status: 'open',
        reply: null,
        created_at: serverTimestamp(),
      });
      toast.success('문의가 정상적으로 접수되었습니다.');
      setIsModalOpen(false);
      setTitle('');
      setContent('');
    } catch {
      toast.error('문의 접수에 실패했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation(); // 아코디언 열림/닫힘 방지
    if (!(await confirm({ message: t('이 문의 내역을 정말 삭제하시겠습니까?'), danger: true }))) return;
    
    try {
      await deleteDoc(doc(db, 'SupportTickets', id));
      toast.success('문의가 삭제되었습니다.');
      if (expandedId === id) setExpandedId(null);
    } catch {
      toast.error('삭제 중 오류가 발생했습니다.');
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedId(prev => prev === id ? null : id);
  };

  return (
    <main className="w-full max-w-[75%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-3 bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
            <HeadphonesIcon className="w-8 h-8 text-blue-600" />
            {t('고객센터')}
          </h1>
          <p className="text-neutral-500 mt-2 font-medium">{t('1:1 문의사항을 남겨주시면 빠르고 정확하게 답변해 드립니다.')}</p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 rounded-xl font-bold transition-colors shadow-lg shadow-blue-500/20"
        >
          <Plus className="w-5 h-5" />
          {t('1:1 문의 접수')}
        </button>
      </header>

      <div className="space-y-4">
        {isLoading ? (
          <div className="p-8 text-center text-neutral-500 animate-pulse">{t('문의 내역을 불러오는 중입니다...')}</div>
        ) : tickets.length === 0 ? (
          <div className="p-12 text-center bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl text-neutral-500">
            {t('아직 접수하신 문의 내역이 없습니다.')}
          </div>
        ) : (
          tickets.map((ticket) => (
            <SupportTicketCard
              key={ticket.id}
              ticket={ticket}
              isExpanded={expandedId === ticket.id}
              onToggleExpand={() => toggleExpand(ticket.id)}
              onDelete={(e) => handleDelete(e, ticket.id)}
            />
          ))
        )}
      </div>

      <SupportTicketModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={title}
        setTitle={setTitle}
        content={content}
        setContent={setContent}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
      />
    </main>
  );
}
