'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, onSnapshot, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { HeadphonesIcon, Clock, CheckCircle, Search, Mail, Building2 } from 'lucide-react';
import { toast } from 'sonner';

export default function AdminSupport() {
  const [tickets, setTickets] = useState<any[]>([]);
  const [filteredTickets, setFilteredTickets] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  
  const [replyText, setReplyText] = useState('');
  const [replyingTo, setReplyingTo] = useState<any | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'SupportTickets'), orderBy('created_at', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetched: any[] = [];
      snapshot.forEach((docSnap) => {
        fetched.push({ id: docSnap.id, ...docSnap.data() });
      });
      setTickets(fetched);
      setIsLoading(false);
    }, (error) => {
      console.error('Failed to fetch support tickets', error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    let result = tickets;
    if (searchTerm) {
      result = result.filter(t => 
        t.title?.toLowerCase().includes(searchTerm.toLowerCase()) || 
        t.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.user_name?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }
    if (filterOpen) {
      result = result.filter(t => t.status === 'open');
    }
    setFilteredTickets(result);
  }, [tickets, searchTerm, filterOpen]);

  const handleReply = async () => {
    if (!replyText.trim() || !replyingTo) {
      toast.error('답변 내용을 입력해주세요.');
      return;
    }

    try {
      await updateDoc(doc(db, 'SupportTickets', replyingTo.id), {
        status: 'closed',
        reply: replyText,
        replied_at: serverTimestamp()
      });
      toast.success('답변이 등록되었습니다.');
      setReplyingTo(null);
      setReplyText('');
    } catch (error) {
      console.error('Reply error:', error);
      toast.error('답변 등록에 실패했습니다.');
    }
  };

  const formatDate = (timestamp: any) => {
    if (!timestamp) return '-';
    const d = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('ko-KR') + ' ' + d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
        <HeadphonesIcon className="w-6 h-6 text-indigo-600" />
        고객 문의 관리
      </h1>

      <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input 
            type="text" 
            placeholder="제목, 이메일, 이름 검색..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
          />
        </div>
        
        <div className="flex gap-4">
          <label className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer">
            <input 
              type="checkbox" 
              checked={filterOpen}
              onChange={(e) => setFilterOpen(e.target.checked)}
              className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
            />
            <span>답변 대기중인 문의만 보기</span>
          </label>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-6 items-start">
        <div className="md:col-span-1 flex flex-col gap-3 h-[calc(100vh-250px)] overflow-y-auto pr-2">
          {isLoading ? (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400">불러오는 중...</div>
          ) : filteredTickets.length === 0 ? (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400 bg-white dark:bg-neutral-900 rounded-xl border border-gray-100 dark:border-neutral-800">문의 내역이 없습니다.</div>
          ) : (
            filteredTickets.map(ticket => (
              <div 
                key={ticket.id} 
                onClick={() => {
                  setReplyingTo(ticket);
                  setReplyText(ticket.reply || '');
                }}
                className={`p-4 rounded-xl cursor-pointer border transition-colors ${replyingTo?.id === ticket.id ? 'border-indigo-500 bg-indigo-50 shadow-md ring-1 ring-indigo-500' : 'bg-white dark:bg-neutral-900 border-gray-200 dark:border-neutral-700 hover:border-indigo-300 hover:shadow-sm'}`}
              >
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{formatDate(ticket.created_at)}</span>
                  {ticket.status === 'open' ? (
                    <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-orange-100 text-orange-700">대기중</span>
                  ) : (
                    <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-green-100 text-green-700">답변완료</span>
                  )}
                </div>
                <h3 className="font-bold text-gray-900 dark:text-white text-sm mb-1 truncate">{ticket.title}</h3>
                <div className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                  <Mail className="w-3 h-3" />
                  <span className="truncate">{ticket.user_name} ({ticket.email})</span>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="md:col-span-2 bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-200 dark:border-neutral-700 overflow-hidden sticky top-6">
          {replyingTo ? (
            <div className="flex flex-col h-[calc(100vh-250px)]">
              <div className="p-6 border-b border-gray-100 dark:border-neutral-800">
                <div className="flex items-center gap-2 mb-3">
                  {replyingTo.status === 'open' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-orange-100 text-orange-800">
                      <Clock className="w-3.5 h-3.5" /> 답변 대기
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-green-100 text-green-800">
                      <CheckCircle className="w-3.5 h-3.5" /> 답변 완료
                    </span>
                  )}
                  <span className="text-sm text-gray-500 dark:text-gray-400">{formatDate(replyingTo.created_at)}</span>
                </div>
                <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-4">{replyingTo.title}</h2>
                
                <div className="flex flex-wrap gap-4 text-sm text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-neutral-800 p-3 rounded-lg border border-gray-100 dark:border-neutral-800">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-gray-700 dark:text-gray-300">작성자:</span>
                    {replyingTo.user_name} ({replyingTo.email})
                  </div>
                  {replyingTo.company_code && (
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-gray-700 dark:text-gray-300"><Building2 className="inline w-4 h-4 -mt-0.5" /> 기업:</span>
                      {replyingTo.company_name} ({replyingTo.company_code})
                    </div>
                  )}
                </div>
              </div>

              <div className="p-6 flex-1 overflow-y-auto">
                <div className="mb-6">
                  <h3 className="text-sm font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wider">문의 내용</h3>
                  <div className="text-gray-800 dark:text-gray-100 whitespace-pre-wrap leading-relaxed bg-gray-50 dark:bg-neutral-800 p-4 rounded-xl border border-gray-100 dark:border-neutral-800">
                    {replyingTo.content}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-indigo-600 mb-2 flex items-center gap-2">
                    <HeadphonesIcon className="w-4 h-4" /> 관리자 답변
                  </h3>
                  {replyingTo.status === 'closed' ? (
                    <div className="text-gray-800 dark:text-gray-100 whitespace-pre-wrap leading-relaxed bg-indigo-50 p-4 rounded-xl border border-indigo-100">
                      {replyingTo.reply}
                    </div>
                  ) : (
                    <textarea
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="고객에게 전송할 답변을 작성해주세요."
                      rows={8}
                      className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow resize-none bg-white dark:bg-neutral-900"
                    />
                  )}
                </div>
              </div>

              {replyingTo.status === 'open' && (
                <div className="p-4 bg-gray-50 dark:bg-neutral-800 border-t border-gray-100 dark:border-neutral-800 flex justify-end">
                  <button
                    onClick={handleReply}
                    className="px-6 py-2.5 font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors shadow-sm"
                  >
                    답변 등록 및 완료 처리
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="h-[calc(100vh-250px)] flex flex-col items-center justify-center text-gray-400">
              <HeadphonesIcon className="w-16 h-16 mb-4 opacity-20" />
              <p>좌측에서 문의 내역을 선택해주세요.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
