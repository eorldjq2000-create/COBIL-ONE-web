"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { collection, query, where, orderBy, getDocs } from "firebase/firestore";
import { ExternalLink, ReceiptText, Calendar } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface PaymentRecord {
  id: string;
  amount: number;
  created_at: any;
  status: string;
  plan_type: string;
  portone_data?: {
    receipt?: {
      url?: string;
    };
    payMethod?: string;
    card?: {
      name?: string;
      number?: string;
    };
  };
}

export default function BillingHistoryPage() {
    const { t } = useLanguage();
  const { appUser } = useAuth();
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchHistory = async () => {
      if (!appUser?.company_code) return;
      try {
        const q = query(
          collection(db, "payments"),
          where("company_code", "==", appUser.company_code),
          orderBy("created_at", "desc")
        );
        const snap = await getDocs(q);
        const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as PaymentRecord));
        setPayments(data);
      } catch (e) {
        console.error("Failed to fetch payments", e);
      } finally {
        setLoading(false);
      }
    };
    fetchHistory();
  }, [appUser]);

  return (
    <div className="max-w-4xl mx-auto p-4 md:p-8 pt-20">
      <div className="flex items-center gap-3 mb-8">
        <div className="p-3 bg-blue-100 dark:bg-blue-900/30 rounded-xl text-blue-600 dark:text-blue-400">
          <ReceiptText className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">{t('결제 내역 및 증빙')}</h1>
          <p className="text-neutral-500">{t('매월 결제된 내역과 카드 매출전표를 조회할 수 있습니다.')}</p>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-12 text-center text-neutral-500">{t('불러오는 중...')}</div>
        ) : payments.length === 0 ? (
          <div className="p-12 text-center text-neutral-500 flex flex-col items-center">
            <ReceiptText className="w-12 h-12 mb-4 opacity-20" />
            <p>{t('결제 내역이 없습니다.')}</p>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 text-sm text-neutral-500">
                <th className="p-4 font-medium">{t('결제 일시')}</th>
                <th className="p-4 font-medium">{t('결제 금액')}</th>
                <th className="p-4 font-medium">{t('결제 수단')}</th>
                <th className="p-4 font-medium text-right">{t('매출전표 (영수증)')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {payments.map(payment => {
                const date = payment.created_at?.toDate?.() || new Date(payment.created_at);
                const receiptUrl = payment.portone_data?.receipt?.url;
                const cardName = payment.portone_data?.card?.name || '신용카드';
                
                return (
                  <tr key={payment.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/20 transition-colors">
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-neutral-400" />
                        <span className="font-medium">{date.toLocaleDateString()} {date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                      </div>
                    </td>
                    <td className="p-4 font-bold">
                      ₩{payment.amount.toLocaleString()}
                    </td>
                    <td className="p-4 text-sm text-neutral-600 dark:text-neutral-400">
                      {cardName}
                    </td>
                    <td className="p-4 text-right">
                      {receiptUrl ? (
                        <button 
                          onClick={() => window.open(receiptUrl, '_blank')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-sm font-bold rounded-lg transition-colors"
                        >
                          <ReceiptText className="w-4 h-4" />
                          {t('전표 조회')}</button>
                      ) : (
                        <span className="text-sm text-neutral-400">{t('제공 안됨')}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
