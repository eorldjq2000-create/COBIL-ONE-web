'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, getDocs } from 'firebase/firestore';
import { RefreshCcw, Search, Download } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { RefundRequiredPanel } from '@/components/payments/RefundRequiredPanel';
import { processRefund, processExtendSubscription, exportPaymentsCsv } from './paymentActions';
import { PaymentsTable } from './PaymentsTable';

export default function AdminPayments() {
  const [payments, setPayments] = useState<any[]>([]);
  const [filteredPayments, setFilteredPayments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const { currentUser } = useAuth();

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
    const success = await processRefund(paymentId, userId, currentUser);
    if (success) {
      setPayments(payments.map(p => (p.id === paymentId || p.payment_id === paymentId ? { ...p, status: 'refunded' } : p)));
    }
  };

  const handleExtend = async (payment: any, days: number) => {
    await processExtendSubscription(payment, days);
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white">결제 및 구독 관리</h1>

      <RefundRequiredPanel />

      <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 flex items-center justify-between">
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
        <div className="flex gap-2">
          <button onClick={fetchPayments} className="flex items-center px-4 py-2 text-sm text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-neutral-800/50 hover:bg-gray-200 rounded-lg transition-colors">
            <RefreshCcw className="w-4 h-4 mr-2" />
            새로고침
          </button>
          <button
            onClick={() => exportPaymentsCsv(filteredPayments)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
          >
            <Download className="w-4 h-4" />
            CSV 추출
          </button>
        </div>
      </div>

      <PaymentsTable
        payments={filteredPayments}
        isLoading={isLoading}
        onExtend={handleExtend}
        onRefund={handleRefund}
      />
    </div>
  );
}
