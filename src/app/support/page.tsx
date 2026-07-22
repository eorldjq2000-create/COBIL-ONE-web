'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, addDoc, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { HeadphonesIcon, Plus, Clock, CheckCircle, ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from "@/contexts/LanguageContext";

export default function SupportPage() {
    const { t } = useLanguage();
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
    } catch (error) {
      console.error('Submit error:', error);
      toast.error('문의 접수에 실패했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatDate = (timestamp: any) => {
    if (!timestamp) return '';
    const d = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return d.toLocaleDateString('ko-KR') + ' ' + d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation(); // 아코디언 열림/닫힘 방지
    if (!confirm('이 문의 내역을 정말 삭제하시겠습니까?')) return;
    
    try {
      await deleteDoc(doc(db, 'SupportTickets', id));
      toast.success('문의가 삭제되었습니다.');
      if (expandedId === id) setExpandedId(null);
    } catch (error) {
      console.error('Delete error:', error);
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
            {t('고객센터')}</h1>
          <p className="text-neutral-500 mt-2 font-medium">{t('1:1 문의사항을 남겨주시면 빠르고 정확하게 답변해 드립니다.')}</p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 rounded-xl font-bold transition-colors shadow-lg shadow-blue-500/20"
        >
          <Plus className="w-5 h-5" />
          {t('1:1 문의 접수')}</button>
      </header>

      <div className="space-y-4">
        {isLoading ? (
          <div className="p-8 text-center text-neutral-500 animate-pulse">{t('문의 내역을 불러오는 중입니다...')}</div>
        ) : tickets.length === 0 ? (
          <div className="p-12 text-center bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl text-neutral-500">
            {t('아직 접수하신 문의 내역이 없습니다.')}</div>
        ) : (
          tickets.map((ticket) => (
            <div 
              key={ticket.id} 
              className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm transition-all"
            >
              {/* Header (Clickable for accordion) */}
              <div 
                onClick={() => toggleExpand(ticket.id)}
                className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex items-center justify-between cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800/50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  {ticket.status === 'open' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400">
                      <Clock className="w-3 h-3" /> {t('대기중')}</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">
                      <CheckCircle className="w-3 h-3" /> {t('답변완료')}</span>
                  )}
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white">{ticket.title}</h2>
                </div>
                
                <div className="flex items-center gap-4">
                  <span className="text-xs text-neutral-500">{formatDate(ticket.created_at)}</span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={(e) => handleDelete(e, ticket.id)}
                      className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                      title={t('삭제하기')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {expandedId === ticket.id ? (
                      <ChevronUp className="w-5 h-5 text-neutral-400" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-neutral-400" />
                    )}
                  </div>
                </div>
              </div>
              
              {/* Expandable Content */}
              {expandedId === ticket.id && (
                <div className="animate-in slide-in-from-top-2 duration-200">
                  <div className="p-5 text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap text-sm leading-relaxed">
                    {ticket.content}
                  </div>
                  
                  {ticket.status === 'closed' && ticket.reply && (
                    <div className="border-t border-blue-100 dark:border-blue-900/30 bg-blue-50 dark:bg-blue-900/10 p-5">
                      <div className="flex items-center gap-2 mb-2 text-blue-700 dark:text-blue-400 font-bold text-sm">
                        <HeadphonesIcon className="w-4 h-4" />
                        {t('운영자 답변')}</div>
                      <div className="text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap text-sm leading-relaxed">
                        {ticket.reply}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-xl rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95">
            <div className="p-6 border-b border-neutral-100 dark:border-neutral-800">
              <h2 className="text-xl font-bold text-neutral-900 dark:text-white">{t('1:1 문의 접수')}</h2>
              <p className="text-sm text-neutral-500 mt-1">{t('요금제 문의, 오류 신고, 기타 제안사항을 남겨주세요.')}</p>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('제목')}</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('문의 제목을 입력하세요')}
                  className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-neutral-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('문의 내용')}</label>
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder={t('문의하실 내용을 상세히 적어주시면 더 빠르고 정확한 답변이 가능합니다.')}
                  rows={8}
                  className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-neutral-900 dark:text-white resize-none"
                />
              </div>
            </div>

            <div className="p-6 bg-neutral-50 dark:bg-neutral-900 border-t border-neutral-100 dark:border-neutral-800 flex justify-end gap-3">
              <button
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 font-medium text-neutral-700 dark:text-neutral-300 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
              >
                {t('취소')}</button>
              <button
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="px-4 py-2 font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50"
              >
                {isSubmitting ? '접수 중...' : '문의 접수하기'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
