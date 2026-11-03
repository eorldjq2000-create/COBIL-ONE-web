"use client"

import dynamic from "next/dynamic"
import { useLanguage } from "@/contexts/LanguageContext"
import type { Item } from "@/hooks/mydb-dashboard/types"

const DashboardPieChart = dynamic(() => import("@/components/DashboardPieChart"), {
  ssr: false,
  loading: () => <div className="p-10 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 min-h-[300px] animate-pulse" />
})

// Stock status ratio pie card of InventoryTab (moved verbatim).
interface InventoryStatusRatioCardProps {
  allItems: Item[]
}

export default function InventoryStatusRatioCard({ allItems }: InventoryStatusRatioCardProps) {
  const { t } = useLanguage()

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between">
      <div>
        <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('wh.ratioTitle') || "자재 재고 상태 비율"}</h2>
        <p className="text-xs text-neutral-400">{t('wh.ratioDesc') || "품절/부족/유통기한 상태 분석"}</p>
      </div>
      {(() => {
        const today = new Date(); today.setHours(0,0,0,0)
        let normalCount = 0
        let lowOnlyCount = 0
        let expOnlyCount = 0
        let overlapCount = 0
        let expiredCount = 0
        
        allItems.forEach(item => {
          const isLow = item.status === "부족" || item.status === "품절"
          const isExpired = item.expiration_date && new Date(item.expiration_date) < today
          const isExpiring = item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / 86400000) <= 30
          
          if (isExpired) expiredCount++
          else if (isLow && isExpiring) overlapCount++
          else if (isLow) lowOnlyCount++
          else if (isExpiring) expOnlyCount++
          else normalCount++
        })

        const chartData = [
          { name: t('wh.statusNormal') || '정상 재고', value: normalCount, color: '#3b82f6' },
          { name: t('wh.statusLow') || '재고 부족', value: lowOnlyCount, color: '#f97316' },
          { name: t('wh.statusExpiring') || '유통기한 임박', value: expOnlyCount, color: '#ef4444' },
          { name: t('wh.statusOverlap') || '부족 및 임박', value: overlapCount, color: '#9333ea' },
          { name: t('wh.statusExpired') || '유통기한 만료', value: expiredCount, color: '#374151' },
        ]

        return <DashboardPieChart data={chartData} total={allItems.length} />
      })()}
    </div>
  )
}
