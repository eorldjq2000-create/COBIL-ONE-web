'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, getDocs, doc, updateDoc, query, where } from 'firebase/firestore';
import { RefreshCcw, Search, CheckCircle, XCircle } from 'lucide-react';

export default function AdminPayments() {
  const [payments, setPayments] = useState<any[]>([]);
  const [filteredPayments, setFilteredPayments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchPayments();
  }, []);

  useEffect(() => {
    if (!searchTerm) {
      setFilteredPayments(payments);
    } else {
      const lower = searchTerm.toLowerCase();
      setFilteredPayments(payments.filter(p => 
        p.user_id?.toLowerCase().includes(lower) || 
        p.payment_id?.toLowerCase().includes(lower)
      ));
    }
  }, [payments, searchTerm]);

  const fetchPayments = async () => {
    setIsLoading(true);
    try {
      const paymentsSnapshot = await getDocs(collection(db, 'payments'));
      const fetchedPayments: any[] = [];
      paymentsSnapshot.forEach((docSnap) => {
        fetchedPayments.push({ id: docSnap.id, ...docSnap.data() });
      });
      fetchedPayments.sort((a, b) => {
        const aTime = a.created_at?.seconds || 0;
        const bTime = b.created_at?.seconds || 0;
        return bTime - aTime;
      });
      setPayments(fetchedPayments);
    } catch (error) {
      console.error('Failed to fetch payments', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRefund = async (paymentId: string, userId: string) => {
    if (!confirm('이 결제 건을 [취소/환불] 처리하시겠습니까?\\n해당 유저의 유료 구독 상태도 즉시 만료(Expired) 처리됩니다.')) return;

    try {
      const paymentsRef = collection(db, 'payments');
      const q = query(paymentsRef, where('payment_id', '==', paymentId));
      const querySnapshot = await getDocs(q);
      
      if (querySnapshot.empty) {
        alert('결제 내역을 찾을 수 없습니다.');
        return;
      }
      
      const docId = querySnapshot.docs[0].id;
      await updateDoc(doc(db, 'payments', docId), { status: 'refunded' });
      await updateDoc(doc(db, 'Users', userId), { subscription_status: 'expired' });

      setPayments(payments.map(p => p.id === paymentId ? { ...p, status: 'refunded' } : p));
      alert('환불 처리가 완료되었으며 유저의 구독 상태가 강등되었습니다.');
    } catch (error) {
      console.error('Refund failed', error);
      alert('오류가 발생했습니다.');
    }
  };

  const formatDate = (timestamp: any) => {
    if (!timestamp) return '-';
    const date = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp);
    if (isNaN(date.getTime())) return '-';
    return date.toLocaleString('ko-KR');
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">결제 및 구독 관리</h1>

      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input 
            type="text" 
            placeholder="결제 고유 ID 또는 유저 ID 검색..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
          />
        </div>
        <button onClick={fetchPayments} className="flex items-center px-4 py-2 text-sm text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">
          <RefreshCcw className="w-4 h-4 mr-2" />
          새로고침
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">결제 정보 (ID/토큰)</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">유저 ID</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">결제 일시</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">금액</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">상태</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">제어</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                    결제 내역을 불러오는 중입니다...
                  </td>
                </tr>
              ) : filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                    결제 내역이 없습니다.
                  </td>
                </tr>
              ) : (
                filteredPayments.map((payment) => (
                  <tr key={payment.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <div className="flex flex-col max-w-xs">
                        <span className="text-sm font-medium text-gray-900 truncate" title={payment.payment_id}>
                          {payment.payment_id}
                        </span>
                        <span className="text-xs text-gray-500 truncate" title={payment.purchase_token}>
                          {payment.purchase_token || '토큰 없음'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {payment.user_id}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {formatDate(payment.created_at)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      ₩{payment.amount?.toLocaleString() || 0}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {payment.status === 'success' ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                          <CheckCircle className="w-3 h-3 mr-1" /> 정상 승인
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                          <XCircle className="w-3 h-3 mr-1" /> 환불/취소됨
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      {payment.status === 'success' && (
                        <button 
                          onClick={() => handleRefund(payment.payment_id, payment.user_id)}
                          className="text-red-600 hover:text-red-900 hover:bg-red-50 px-3 py-1 rounded-md transition-colors border border-transparent hover:border-red-200"
                        >
                          환불 처리
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
