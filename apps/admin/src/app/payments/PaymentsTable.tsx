'use client';

import { CheckCircle, XCircle, Clock } from 'lucide-react';
import { formatKstDateTime } from '@/lib/kst';

interface PaymentsTableProps {
  payments: any[];
  isLoading: boolean;
  onExtend: (payment: any, days: number) => void;
  onRefund: (paymentId: string, userId: string) => void;
}

export function PaymentsTable({
  payments,
  isLoading,
  onExtend,
  onRefund,
}: PaymentsTableProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-neutral-800">
          <thead className="bg-gray-50 dark:bg-neutral-800">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">결제 정보 (ID/토큰)</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">유저 ID</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">결제 일시</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">플랜 및 주기</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">금액</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">상태</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">제어</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-neutral-900 divide-y divide-gray-200 dark:divide-neutral-800">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                  결제 내역을 불러오는 중입니다...
                </td>
              </tr>
            ) : payments.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                  결제 내역이 없습니다.
                </td>
              </tr>
            ) : (
              payments.map((payment) => (
                <tr key={payment.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                  <td className="px-6 py-4">
                    <div className="flex flex-col max-w-xs">
                      <span className="text-sm font-medium text-gray-900 dark:text-white truncate" title={payment.payment_id}>
                        {payment.payment_id}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400 truncate" title={payment.purchase_token}>
                        {payment.purchase_token || '토큰 없음'}
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                    {payment.user_id}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                    {formatKstDateTime(payment.created_at, 'locale') || '-'}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                    <div className="font-bold text-gray-900 dark:text-white">{payment.plan_type || '-'}</div>
                    <div className="text-xs">{payment.billing_cycle === 'MONTHLY' ? '월간 결제' : '-'}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-white">
                    ₩{payment.amount ? Number(payment.amount).toLocaleString('ko-KR') : 0}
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
                    <div className="flex justify-end gap-2">
                      <button onClick={() => onExtend(payment, 7)} title="7일 연장"
                        className="px-3 py-1.5 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors flex items-center">
                        <Clock className="w-3.5 h-3.5 mr-1" /> +7일
                      </button>
                      <button onClick={() => onExtend(payment, 30)} title="30일 연장"
                        className="px-3 py-1.5 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-md transition-colors flex items-center">
                        <Clock className="w-3.5 h-3.5 mr-1" /> +30일
                      </button>
                      {payment.status !== 'refunded' && (
                        <button
                          onClick={() => onRefund(payment.payment_id, payment.user_id)}
                          className="px-3 py-1.5 text-red-600 bg-red-50 hover:bg-red-100 rounded-md transition-colors"
                        >
                          환불/만료
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
