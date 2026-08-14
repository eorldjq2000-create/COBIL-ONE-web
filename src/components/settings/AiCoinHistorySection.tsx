"use client"

import React, { useEffect, useState } from 'react'
import { Coins, ArrowDownRight, ArrowUpRight, Loader2 } from 'lucide-react'
import { db } from '@/lib/firebase'
import { collection, query, where, orderBy, limit, onSnapshot } from 'firebase/firestore'
import { useLanguage } from "@/contexts/LanguageContext"

interface AiCoinHistorySectionProps {
  appUser: any
}

export default function AiCoinHistorySection({ appUser }: AiCoinHistorySectionProps) {
  const { t, formatCurrency } = useLanguage();
  const [history, setHistory] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false)
      return
    }

    const q = query(
      collection(db, 'CoinTransactions'),
      // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 컬렉션의 기존 Firestore 필드명 companyCode
      where('companyCode', '==', appUser.company_code),
      // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 컬렉션의 기존 Firestore 필드명 createdAt
      orderBy('createdAt', 'desc'),
      limit(50)
    )

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }))
      setHistory(docs)
      setLoading(false)
    }, (error) => {
      console.error('Error fetching coin history:', error)
      setLoading(false)
    })

    return () => unsubscribe()
  }, [appUser?.company_code])

  return (
    <section className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden transition">
      <div className="w-full p-6 flex flex-col hover:bg-neutral-50 dark:hover:bg-neutral-850 transition">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 bg-blue-50 dark:bg-blue-950 text-blue-600 rounded-xl">
            <Coins className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white flex items-center gap-2">
              {t('AI 코인 사용 내역')}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {t('스마트 영수증 및 문서 분석을 위해 사용된 코인과 환불 내역을 확인합니다.')}
            </p>
          </div>
        </div>

        <div className="bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 p-4 min-h-[200px]">
          {loading ? (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="w-6 h-6 animate-spin text-neutral-400" />
            </div>
          ) : history.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-neutral-500 text-sm">
              <Coins className="w-8 h-8 mb-2 opacity-20" />
              {t('아직 코인 사용 내역이 없습니다.')}
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((item) => {
                const isRefund = item.amount > 0;
                // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 Firestore 필드명 createdAt
                const isStuck = !isRefund && item.status === 'PROCESSING' && item.createdAt && (Date.now() - item.createdAt.seconds * 1000 > 15000);
                const isFailed = !isRefund && item.status === 'FAILED';

                let iconColor = isRefund ? 'bg-green-50 text-green-600 dark:bg-green-900/20' : 'bg-red-50 text-red-600 dark:bg-red-900/20';
                let textColor = isRefund ? 'text-green-600' : 'text-red-600';
                
                if (isStuck || isFailed) {
                  iconColor = 'bg-orange-50 text-orange-600 dark:bg-orange-900/20';
                  textColor = 'text-orange-600';
                } else if (!isRefund && item.status === 'PROCESSING') {
                  iconColor = 'bg-blue-50 text-blue-600 dark:bg-blue-900/20';
                  textColor = 'text-blue-600';
                }

                return (
                  <div key={item.id} className="flex items-center justify-between p-3 bg-white dark:bg-neutral-900 rounded-lg border border-neutral-100 dark:border-neutral-800 shadow-sm">
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-lg ${iconColor}`}>
                        {isRefund ? <ArrowUpRight className="w-4 h-4" /> : (item.status === 'PROCESSING' && !isStuck) ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowDownRight className="w-4 h-4" />}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                          {item.refId && item.refType === 'JOURNAL_ENTRY' ? (
                            <a
                              href={`/finance/journal-entries?highlight=${item.refId}`}
                              className="hover:underline text-blue-600 dark:text-blue-400 flex items-center gap-1"
                              title={t('해당 전표로 이동')}
                            >
                              {t(item.description || (isRefund ? '코인 환불' : '코인 사용'))}
                            </a>
                          ) : (
                            t(item.description || (isRefund ? '코인 환불' : '코인 사용'))
                          )}
                          {(isStuck || isFailed) && (
                            <span className="text-[10px] font-bold text-orange-600 px-1.5 py-0.5 bg-orange-100 dark:bg-orange-900/30 rounded-md whitespace-nowrap">
                              {t('환불 처리 중')}
                            </span>
                          )}
                          {(!isRefund && item.status === 'PROCESSING' && !isStuck) && (
                            <span className="text-[10px] font-bold text-blue-600 px-1.5 py-0.5 bg-blue-100 dark:bg-blue-900/30 rounded-md whitespace-nowrap">
                              {t('분석 진행 중')}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-neutral-500">
                          {/* eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 Firestore 필드명 createdAt */}
                          {item.createdAt?.seconds ? new Date(item.createdAt.seconds * 1000).toLocaleString() : ''}
                        </div>
                      </div>
                    </div>
                    <div className={`text-sm font-extrabold ${textColor}`}>
                      {isRefund ? '+' : ''}{item.amount}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
