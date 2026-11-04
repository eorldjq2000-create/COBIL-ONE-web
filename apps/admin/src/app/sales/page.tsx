"use client"

import dynamic from "next/dynamic"
import { BarChart3 } from "lucide-react"
import { useState, useEffect } from "react"
import { db } from "@/lib/firebase"
import { collection, getDocs, query, where } from "firebase/firestore"

// ssr: false 로 설정하여 Hydration 에러 방지
const SalesChart = dynamic(() => import("@/components/SalesChart"), { ssr: false })

export default function SalesPage() {
  const [salesData, setSalesData] = useState<{ name: string; total: number }[]>([])
  const [rawPayments, setRawPayments] = useState<any[]>([])
  const [viewType, setViewType] = useState<'monthly' | 'yearly'>('monthly')
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const fetchSalesData = async () => {
      try {
        const paymentsRef = collection(db, 'payments')
        // status === 'success' 인 결제만 가져오기
        const q = query(paymentsRef, where('status', '==', 'success'))
        const querySnapshot = await getDocs(q)
        
        const payments: any[] = []
        querySnapshot.forEach((doc) => {
          payments.push(doc.data())
        })
        setRawPayments(payments)
      } catch (error) {
        console.error('Failed to fetch sales data', error)
      } finally {
        setIsLoading(false)
      }
    }

    fetchSalesData()
  }, [])

  useEffect(() => {
    if (viewType === 'monthly') {
      const monthlyTotals: { [key: string]: number } = {}
      const currentYear = new Date().getFullYear()

      // 1월~12월 초기화
      for (let i = 1; i <= 12; i++) {
        monthlyTotals[`${i}월`] = 0
      }

      rawPayments.forEach((data) => {
        if (data.created_at) {
          const date = data.created_at.seconds 
            ? new Date(data.created_at.seconds * 1000) 
            : new Date(data.created_at)
          
          if (date.getFullYear() === currentYear) {
            const monthStr = `${date.getMonth() + 1}월`
            monthlyTotals[monthStr] += (data.amount || 0)
          }
        }
      })

      setSalesData(Object.keys(monthlyTotals).map(month => ({
        name: month,
        total: monthlyTotals[month]
      })))
    } else {
      const yearlyTotals: { [key: string]: number } = {}
      
      rawPayments.forEach((data) => {
        if (data.created_at) {
          const date = data.created_at.seconds 
            ? new Date(data.created_at.seconds * 1000) 
            : new Date(data.created_at)
          
          const yearStr = `${date.getFullYear()}년`
          if (!yearlyTotals[yearStr]) {
            yearlyTotals[yearStr] = 0
          }
          yearlyTotals[yearStr] += (data.amount || 0)
        }
      })
      
      const currentYear = new Date().getFullYear();
      const yearsToDisplay = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1, currentYear + 2];
      
      const formattedData = yearsToDisplay.map(year => {
        const yearStr = `${year}년`;
        return {
          name: yearStr,
          total: yearlyTotals[yearStr] || 0
        };
      });

      setSalesData(formattedData);
    }
  }, [rawPayments, viewType])

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm">
        <div>
          <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
            매출 통계 차트
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-1">
            월별 및 연도별 매출 현황을 한눈에 파악하세요.
          </p>
        </div>
      </header>

      <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-100 dark:bg-emerald-900/50 rounded-full">
              <BarChart3 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
              {viewType === 'monthly' ? `${new Date().getFullYear()}년 월별 매출 추이` : '연도별 매출 추이'}
            </h2>
          </div>
          
          <div className="flex bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg">
            <button
              onClick={() => setViewType('monthly')}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-all ${
                viewType === 'monthly'
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-sm'
                  : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
              }`}
            >
              올해 월별
            </button>
            <button
              onClick={() => setViewType('yearly')}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-all ${
                viewType === 'yearly'
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-sm'
                  : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
              }`}
            >
              전체 연도별
            </button>
          </div>
        </div>
        
        <div className="h-[400px] w-full">
          {isLoading ? (
            <div className="w-full h-full flex items-center justify-center text-gray-500">
              데이터를 불러오는 중입니다...
            </div>
          ) : (
            <SalesChart data={salesData} type="area" />
          )}
        </div>
      </section>
    </main>
  )
}
