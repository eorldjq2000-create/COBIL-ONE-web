'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp } from 'firebase/firestore';
import { Megaphone, Plus, Trash2, Edit2, AlertTriangle, CheckCircle, Ban } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { logAdminAction } from '@/lib/auditLogger';

export default function AdminSystemNotices() {
  const [notices, setNotices] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { appUser } = useAuth();
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    const q = query(collection(db, 'SystemNotices'), orderBy('created_at', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetched: any[] = [];
      snapshot.forEach((docSnap) => {
        fetched.push({ id: docSnap.id, ...docSnap.data() });
      });
      setNotices(fetched);
      setIsLoading(false);
    }, (error) => {
      console.error('Failed to fetch system notices', error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const openModal = (notice?: any) => {
    if (notice) {
      setEditingId(notice.id);
      setTitle(notice.title);
      setContent(notice.content);
      setIsUrgent(notice.is_urgent || false);
      setIsActive(notice.is_active !== false); // default true
    } else {
      setEditingId(null);
      setTitle('');
      setContent('');
      setIsUrgent(false);
      setIsActive(true);
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setTitle('');
    setContent('');
    setIsUrgent(false);
    setIsActive(true);
  };

  const handleSave = async () => {
    if (!title.trim() || !content.trim()) {
      toast.error('제목과 내용을 모두 입력해주세요.');
      return;
    }

    try {
      const payload = {
        title,
        content,
        is_urgent: isUrgent,
        is_active: isActive,
      };

      if (editingId) {
        await updateDoc(doc(db, 'SystemNotices', editingId), {
          ...payload,
          updated_at: serverTimestamp()
        });
        if (appUser) await logAdminAction(appUser.uid, appUser.email || '', 'UPDATE_NOTICE', editingId, `공지사항 수정: ${title}`);
        toast.success('공지사항이 수정되었습니다.');
      } else {
        const docRef = await addDoc(collection(db, 'SystemNotices'), {
          ...payload,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp()
        });
        if (appUser) await logAdminAction(appUser.uid, appUser.email || '', 'CREATE_NOTICE', docRef.id, `새 공지사항 작성: ${title}`);
        toast.success('새 공지사항이 등록되었습니다.');
      }
      closeModal();
    } catch (error) {
      console.error('Save error', error);
      toast.error('저장에 실패했습니다.');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('정말로 이 공지사항을 삭제하시겠습니까?')) return;
    try {
      await deleteDoc(doc(db, 'SystemNotices', id));
      if (appUser) await logAdminAction(appUser.uid, appUser.email || '', 'DELETE_NOTICE', id, `공지사항 삭제됨`);
      toast.success('삭제되었습니다.');
    } catch (error) {
      console.error('Delete error', error);
      toast.error('삭제에 실패했습니다.');
    }
  };

  const handleToggleActive = async (id: string, currentStatus: boolean) => {
    try {
      await updateDoc(doc(db, 'SystemNotices', id), {
        is_active: !currentStatus,
        updated_at: serverTimestamp()
      });
      if (appUser) await logAdminAction(appUser.uid, appUser.email || '', 'TOGGLE_NOTICE', id, `공지 노출 상태 변경 (${currentStatus ? '숨김' : '노출'})`);
      toast.success(currentStatus ? '공지가 숨김 처리되었습니다.' : '공지가 다시 활성화되었습니다.');
    } catch (error) {
      console.error('Toggle error', error);
      toast.error('상태 변경에 실패했습니다.');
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
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <Megaphone className="w-6 h-6 text-indigo-600" />
          시스템 공지 관리
        </h1>
        <button
          onClick={() => openModal()}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors shadow-sm font-medium text-sm"
        >
          <Plus className="w-4 h-4" />
          새 공지 작성
        </button>
      </div>

      <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-neutral-800">
            <thead className="bg-gray-50 dark:bg-neutral-800">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">상태</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">제목</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">작성일</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">관리</th>
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-neutral-900 divide-y divide-gray-200 dark:divide-neutral-800">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                    데이터를 불러오는 중입니다...
                  </td>
                </tr>
              ) : notices.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                    등록된 공지사항이 없습니다.
                  </td>
                </tr>
              ) : (
                notices.map((notice) => (
                  <tr key={notice.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex flex-col gap-1">
                        {notice.is_active ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                            노출 중
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 dark:bg-neutral-800/50 text-gray-800 dark:text-gray-100">
                            숨김
                          </span>
                        )}
                        {notice.is_urgent && (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800 w-fit">
                            긴급
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm font-medium text-gray-900 dark:text-white">{notice.title}</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 mt-1 truncate max-w-md">{notice.content}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                      {formatDate(notice.created_at)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex justify-end space-x-2">
                        <button
                          onClick={() => handleToggleActive(notice.id, notice.is_active)}
                          className="text-gray-500 dark:text-gray-400 hover:text-indigo-600 p-2 rounded-lg transition-colors"
                          title={notice.is_active ? '숨기기' : '노출하기'}
                        >
                          {notice.is_active ? <Ban className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                        </button>
                        <button
                          onClick={() => openModal(notice)}
                          className="text-gray-500 dark:text-gray-400 hover:text-blue-600 p-2 rounded-lg transition-colors"
                          title="수정"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(notice.id)}
                          className="text-gray-500 dark:text-gray-400 hover:text-red-600 p-2 rounded-lg transition-colors"
                          title="삭제"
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

      {isModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-2xl rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95">
            <div className="p-6 border-b border-gray-100 dark:border-neutral-800">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                {editingId ? '공지사항 수정' : '새 공지사항 작성'}
              </h2>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">제목</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="공지사항 제목을 입력하세요"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">내용</label>
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="공지사항 내용을 상세히 입력하세요"
                  rows={8}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow resize-none"
                />
              </div>

              <div className="flex items-center gap-6 pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isUrgent}
                    onChange={(e) => setIsUrgent(e.target.checked)}
                    className="w-4 h-4 text-red-600 rounded focus:ring-red-500"
                  />
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1">
                    <AlertTriangle className="w-4 h-4 text-red-500" />
                    긴급 공지 (빨간색 라벨)
                  </span>
                </label>
                
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500"
                  />
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1">
                    <CheckCircle className="w-4 h-4 text-indigo-500" />
                    즉시 노출
                  </span>
                </label>
              </div>
            </div>

            <div className="p-6 bg-gray-50 dark:bg-neutral-800 border-t border-gray-100 dark:border-neutral-800 flex justify-end gap-3">
              <button
                onClick={closeModal}
                className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-neutral-900 border border-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition-colors"
              >
                취소
              </button>
              <button
                onClick={handleSave}
                className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors shadow-sm"
              >
                {editingId ? '수정 내용 저장' : '등록하기'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
