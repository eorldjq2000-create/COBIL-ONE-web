"use client"

import { useState, useEffect } from "react"
import { collection, query, where, getDocs, Timestamp, collectionGroup } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { toast } from "sonner"
import { BarChart as BarChartIcon, TrendingUp, AlertCircle, PackageX, Calendar } from "lucide-react"
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts"
import { useLanguage } from "@/contexts/LanguageContext";

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#6366f1', '#ec4899']

export default function AnalyticsPage() {
    const { t } = useLanguage();
  const { appUser } = useAuth()
  const [loading, setLoading] = useState(true)
  
  // Data states
  const [totalAssetValue, setTotalAssetValue] = useState(0)
  const [branchShareData, setBranchShareData] = useState<any[]>([])
  const [topItemsData, setTopItemsData] = useState<any[]>([])
  const [lowStockItems, setLowStockItems] = useState<any[]>([])
  const [deadStockItems, setDeadStockItems] = useState<any[]>([])

  useEffect(() => {
    if (!appUser?.company_code) return
    fetchAnalyticsData()
  }, [appUser?.company_code])

  const fetchAnalyticsData = async () => {
    setLoading(true)
    try {
      // 1. Fetch Branches for names
      const branchQ = query(
        collection(db, "Companies", appUser!.company_code, "Inventory_Lists"),
        where("is_deleted", "==", false)
      )
      const branchSnap = await getDocs(branchQ)
      const branchMap: Record<string, string> = {}
      branchSnap.docs.forEach(d => {
        branchMap[d.id] = d.data().list_name
      })

      // 2. Fetch all active items
      const itemsDocs: any[] = []
      for (const branchId of Object.keys(branchMap)) {
        const branchItemsQ = collection(db, "Companies", appUser!.company_code, "Lists", branchId, "Items")
        const snap = await getDocs(branchItemsQ)
        snap.forEach(doc => itemsDocs.push({ id: doc.id, data: doc.data(), list_id: branchId }))
      }
      
      let totalAsset = 0
      const branchAssetMap: Record<string, number> = {}
      const lowStock: any[] = []
      const deadStock: any[] = []

      // Date calculations
      const now = new Date()
      const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000)
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

      itemsDocs.forEach(itemDoc => {
        const docId = itemDoc.id
        const data = itemDoc.data
        if (data.is_deleted) return
        
        const qty = data.quantity || 0
        const price = data.price || 0
        const assetValue = qty * price
        
        totalAsset += assetValue
        
        // Branch Share
        if (itemDoc.list_id) {
          branchAssetMap[itemDoc.list_id] = (branchAssetMap[itemDoc.list_id] || 0) + assetValue
        }

        if (qty > 0 && qty <= 5) {
          lowStock.push({ id: docId, ...data, branchName: branchMap[itemDoc.list_id] || '미지정' })
        }

        // Dead stock (qty > 0 but not updated in 60 days)
        const updatedTime = data.updated_at?.toDate() || new Date(0)
        if (qty > 0 && updatedTime < sixtyDaysAgo) {
          deadStock.push({ 
            id: docId, 
            ...data, 
            branchName: branchMap[itemDoc.list_id] || '미지정',
            daysInactive: Math.floor((now.getTime() - updatedTime.getTime()) / (1000 * 3600 * 24))
          })
        }
      })

      setTotalAssetValue(totalAsset)

      const formattedBranchData = Object.entries(branchAssetMap)
        .map(([id, value]) => ({
          name: branchMap[id] || '알 수 없음',
          value
        }))
        .filter(b => b.value > 0)
        .sort((a, b) => b.value - a.value)
      setBranchShareData(formattedBranchData)
      setLowStockItems(lowStock)
      setDeadStockItems(deadStock)

      // 3. Fetch Top 5 Active Items (Transaction volume in last 30 days)
      const historyQ = query(
        collection(db, "Companies", appUser!.company_code, "Inventory_Transactions"),
        where("created_at", ">=", Timestamp.fromDate(thirtyDaysAgo))
      )
      const historySnap = await getDocs(historyQ)
      
      const activityMap: Record<string, {name: string, count: number, branchName: string}> = {}
      historySnap.docs.forEach(doc => {
        const data = doc.data()
        // Use item_id to separate items by branch, fallback to sku_code if missing
        const b = data.item_id || data.sku_code
        if (!b) return
        if (!activityMap[b]) {
          const branchName = data.list_id ? (branchMap[data.list_id] || "알 수 없는 창고") : "알 수 없는 창고"
          activityMap[b] = { 
            name: data.item_name || b, 
            count: 0,
            branchName
          }
        }
        activityMap[b].count += Math.abs(data.quantity || 0)
      })

      const top5 = Object.values(activityMap)
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)
      
      setTopItemsData(top5)

    } catch (error) {
      console.error(error)
      toast.error("통계 데이터를 불러오는데 실패했습니다.")
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center h-[60vh]">
        <div className="w-8 h-8 border-4 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-neutral-900 dark:text-white flex items-center gap-3">
            <BarChartIcon className="w-8 h-8 text-blue-500" />
            {t('고급 통계 대시보드')}</h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-2">
            {t('최근 30일 데이터를 기준으로 핵심 지표를 분석합니다.')}</p>
        </div>
        <div className="flex items-center gap-2 bg-neutral-100 dark:bg-neutral-800 px-4 py-2 rounded-xl text-sm text-neutral-600 dark:text-neutral-300 font-medium">
          <Calendar className="w-4 h-4" />
          {t('최근 30일 기준')}</div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Total Asset Card */}
        <div className="bg-gradient-to-br from-blue-600 to-indigo-700 rounded-2xl p-6 text-white shadow-lg shadow-blue-900/20 col-span-1 lg:col-span-3">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-blue-100 font-medium mb-1">{t('총 재고 자산 가치')}</p>
              <h2 className="text-4xl md:text-5xl font-black">
                ₩{totalAssetValue.toLocaleString()}
              </h2>
            </div>
            <div className="p-3 bg-white/20 rounded-xl backdrop-blur-md">
              <TrendingUp className="w-8 h-8" />
            </div>
          </div>
        </div>

        {/* Branch Share Chart */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm col-span-1 lg:col-span-1 min-h-[300px]">
          <h3 className="font-bold text-lg text-neutral-900 dark:text-white mb-4">{t('지점별 재고 자산 점유율')}</h3>
          {branchShareData.length > 0 ? (
            <div className="flex flex-col h-full">
              <div className="flex-none">
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={branchShareData}
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={90}
                      paddingAngle={2}
                      minAngle={15}
                      dataKey="value"
                    >
                      {branchShareData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <RechartsTooltip formatter={(value: number) => `₩${value.toLocaleString()}`} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-4 max-h-[120px] overflow-y-auto pr-2 space-y-2">
                {branchShareData.map((entry, index) => (
                  <div key={index} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: COLORS[index % COLORS.length] }}></div>
                      <span className="text-neutral-700 dark:text-neutral-300 truncate max-w-[150px]" title={entry.name}>{entry.name}</span>
                    </div>
                    <span className="font-semibold text-neutral-900 dark:text-white">
                      ₩{entry.value.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-neutral-400">{t('데이터 없음')}</div>
          )}
        </div>

        {/* Top 5 Active Items */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm col-span-1 lg:col-span-2 min-h-[300px]">
          <h3 className="font-bold text-lg text-neutral-900 dark:text-white mb-4">{t('입출고 활성 품목 Top 5 (최근 30일)')}</h3>
          {topItemsData.length > 0 ? (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={topItemsData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e5e5" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} />
                <YAxis axisLine={false} tickLine={false} />
                <RechartsTooltip 
                  cursor={{fill: 'transparent'}}
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="bg-white dark:bg-neutral-800 p-3 border border-neutral-200 dark:border-neutral-700 shadow-md rounded-lg">
                          <p className="font-bold text-neutral-900 dark:text-white mb-1">{data.name}</p>
                          <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-2">{t('창고:')}{data.branchName}</p>
                          <p className="text-sm text-blue-600 dark:text-blue-400 font-semibold">{t('총 변동 수량:')}{data.count.toLocaleString()}{t('개')}</p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} name={t('총 변동 수량')} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-neutral-400">{t('데이터 없음')}</div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        {/* Low Stock Warning */}
        <div className="bg-white dark:bg-neutral-900 border border-red-100 dark:border-red-900/50 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-xl">
              <AlertCircle className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-lg text-neutral-900 dark:text-white">{t('안전재고 미달 (5개 이하)')}</h3>
          </div>
          
          <div className="max-h-64 overflow-y-auto space-y-3 pr-2">
            {lowStockItems.length > 0 ? lowStockItems.map(item => (
              <div key={item.id} className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl">
                <div>
                  <p className="font-bold text-neutral-900 dark:text-white">{item.item_name}</p>
                  <p className="text-xs text-neutral-500">{item.branchName}</p>
                </div>
                <div className="text-right">
                  <span className="font-bold text-red-600 dark:text-red-400">{item.quantity}{t('개')}</span>
                </div>
              </div>
            )) : (
              <p className="text-neutral-500 text-center py-8">{t('미달된 품목이 없습니다.')}</p>
            )}
          </div>
        </div>

        {/* Dead Stock */}
        <div className="bg-white dark:bg-neutral-900 border border-orange-100 dark:border-orange-900/50 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 rounded-xl">
              <PackageX className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-lg text-neutral-900 dark:text-white">{t('장기 미이동 악성 재고 (60일 이상)')}</h3>
          </div>
          
          <div className="max-h-64 overflow-y-auto space-y-3 pr-2">
            {deadStockItems.length > 0 ? deadStockItems.map(item => (
              <div key={item.id} className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl">
                <div>
                  <p className="font-bold text-neutral-900 dark:text-white">{item.item_name}</p>
                  <p className="text-xs text-neutral-500">{item.branchName} • <span className="text-orange-500">{item.daysInactive}{t('일 방치됨')}</span></p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-neutral-900 dark:text-white">{item.quantity}{t('개')}</p>
                  <p className="text-xs font-medium text-neutral-500">₩{(item.quantity * (item.price || 0)).toLocaleString()}</p>
                </div>
              </div>
            )) : (
              <p className="text-neutral-500 text-center py-8">{t('장기 미이동 재고가 없습니다.')}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
