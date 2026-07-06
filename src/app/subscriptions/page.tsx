"use client"

import { useState } from "react"
import { Search, CreditCard, Ban, RefreshCcw, ShieldAlert } from "lucide-react"
import { toast } from "sonner"

export default function SubscriptionsPage() {
  const [searchTerm, setSearchTerm] = useState("")

  // Mock Data
  const mockSubscriptions = [
    { id: "sub_1", company: "A 건설", plan: "COMPANY_15", status: "ACTIVE", price: 150000, nextBillDate: "2026-08-01" },
    { id: "sub_2", company: "B 유통", plan: "COMPANY_5", status: "ACTIVE", price: 50000, nextBillDate: "2026-07-25" },
    { id: "sub_3", company: "C 테크", plan: "COMPANY_UNLIMITED", status: "EXPIRED", price: 300000, nextBillDate: "-" },
  ]

  const handleRefund = (company: string) => {
    toast.success(`${company}의 이번 달 결제건에 대한 수동 환불이 완료되었습니다.`)
  }

  const handleCancel = (company: string) => {
    toast.error(`${company}의 구독을 강제로 해지했습니다.`)
  }

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm">
        <div>
          <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
            구독 및 결제 관리
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-1">
            전체 고객사의 구독 상태를 모니터링하고 CS 처리를 진행하세요.
          </p>
        </div>
      </header>

      <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm">
        <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-900/50 rounded-full">
              <CreditCard className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-neutral-900 dark:text-white">전체 구독 회원 상태</h2>
            </div>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              placeholder="고객사 이름 검색..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-neutral-50 dark:bg-neutral-900/80 border-b border-neutral-200 dark:border-neutral-800">
              <tr>
                <th className="font-semibold py-4 px-6 text-neutral-500">고객사</th>
                <th className="font-semibold py-4 px-6 text-neutral-500">요금제</th>
                <th className="font-semibold py-4 px-6 text-neutral-500">상태</th>
                <th className="font-semibold py-4 px-6 text-neutral-500">결제 금액</th>
                <th className="font-semibold py-4 px-6 text-neutral-500">다음 결제일</th>
                <th className="font-semibold py-4 px-6 text-neutral-500 text-right">관리 (CS)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {mockSubscriptions.filter(s => s.company.includes(searchTerm)).map((sub) => (
                <tr key={sub.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                  <td className="py-4 px-6 font-bold text-neutral-900 dark:text-white">{sub.company}</td>
                  <td className="py-4 px-6 text-neutral-600 dark:text-neutral-300">{sub.plan}</td>
                  <td className="py-4 px-6">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                      sub.status === 'ACTIVE' 
                        ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400' 
                        : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400'
                    }`}>
                      {sub.status}
                    </span>
                  </td>
                  <td className="py-4 px-6 text-neutral-600 dark:text-neutral-300">₩{sub.price.toLocaleString()}</td>
                  <td className="py-4 px-6 text-neutral-500">{sub.nextBillDate}</td>
                  <td className="py-4 px-6 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button 
                        onClick={() => handleRefund(sub.company)}
                        className="flex items-center gap-1 px-3 py-1.5 bg-yellow-100 hover:bg-yellow-200 text-yellow-700 dark:bg-yellow-900/30 dark:hover:bg-yellow-900/50 dark:text-yellow-400 rounded-lg text-xs font-bold transition-colors"
                      >
                        <RefreshCcw className="w-3.5 h-3.5" />
                        수동 환불
                      </button>
                      <button 
                        onClick={() => handleCancel(sub.company)}
                        className="flex items-center gap-1 px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-700 dark:bg-red-900/30 dark:hover:bg-red-900/50 dark:text-red-400 rounded-lg text-xs font-bold transition-colors"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        강제 해지
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}
