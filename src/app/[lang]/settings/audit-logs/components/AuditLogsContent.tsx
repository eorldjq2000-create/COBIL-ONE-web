"use client"
import React, { useState, useEffect } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { db } from '@/lib/firebase'
import { collection, query, orderBy, limit, startAfter, getDocs, where } from 'firebase/firestore'
import { toast } from 'sonner'
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"

interface AuditLog {
  id: string
  branch_code: string
  user_name: string
  user_rank: string
  module: string
  action: string
  document_id: string
  created_at?: any
  // eslint-disable-next-line no-restricted-syntax -- 레거시 필드 호환
  createdAt?: any
  searchTokens?: string[]
}

export default function AuditLogsContent() {
  const { t } = useLanguage()
  const { appUser } = useAuth()
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [lastVisible, setLastVisible] = useState<any>(null)
  const [hasMore, setHasMore] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)

  // Filters
  const [branchFilter, setBranchFilter] = useState('ALL')
  const [moduleFilter, setModuleFilter] = useState('ALL')
  const [actionFilter, setActionFilter] = useState('ALL')
  const [searchKeyword, setSearchKeyword] = useState('')

  useEffect(() => {
    fetchLogs(true)
  }, [branchFilter, moduleFilter, actionFilter, searchKeyword, appUser])

  const fetchLogs = async (reset = false) => {
    if (!appUser?.company_code) return
    if (reset) {
      setLoading(true)
      setLogs([])
      setLastVisible(null)
      setHasMore(true)
    }

    try {
      const constraints: any[] = []
      if (branchFilter !== 'ALL') constraints.push(where('branch_code', '==', branchFilter))
      if (moduleFilter !== 'ALL') constraints.push(where('module', '==', moduleFilter))
      if (actionFilter !== 'ALL') constraints.push(where('action', '==', actionFilter))
      if (searchKeyword.trim() !== '') {
        const normalizedKeyword = searchKeyword.toLowerCase().replace(/-/g, '').replace(/\s/g, '')
        constraints.push(where('searchTokens', 'array-contains', normalizedKeyword))
      }
      constraints.push(orderBy('created_at', 'desc'))
      if (!reset && lastVisible) constraints.push(startAfter(lastVisible))
      constraints.push(limit(50))

      const q = query(collection(db, "Companies", appUser.company_code, "AuditLogs"), ...constraints)
      const snap = await getDocs(q)
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() } as AuditLog))

      if (reset) {
        setLogs(data)
      } else {
        setLogs(prev => [...prev, ...data])
      }

      if (snap.docs.length > 0) setLastVisible(snap.docs[snap.docs.length - 1])
      setHasMore(snap.docs.length === 50)
    } catch (err) {
      console.error(err)
      toast.error(t('로그를 불러오는데 실패했습니다.'))
    } finally {
      setLoading(false)
      setIsLoadingMore(false)
    }
  }

  const handleLoadMore = () => {
    if (!hasMore || isLoadingMore) return
    setIsLoadingMore(true)
    fetchLogs(false)
  }

  const formatTime = (ts: any) => {
    if (!ts) return ''
    const d = ts.toDate ? ts.toDate() : new Date(ts)
    return d.toLocaleString('ko-KR')
  }

  if (loading && logs.length === 0) return <div className="p-4">{t('로딩 중...')}</div>

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('전체 감사 로그 (CCTV)')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4 mb-6 flex-wrap">
            <select className="border p-2 rounded" value={branchFilter} onChange={e => setBranchFilter(e.target.value)}>
              <option value="ALL">{t('전체 지점')}</option>
              <option value="HQ">{t('본사')}</option>
              <option value="A지점">{t('A지점')}</option>
            </select>
            <select className="border p-2 rounded" value={moduleFilter} onChange={e => setModuleFilter(e.target.value)}>
              <option value="ALL">{t('전체 모듈')}</option>
              <option value="SalesOrders">{t('영업수주')}</option>
              <option value="JournalEntries">{t('회계전표')}</option>
            </select>
            <select className="border p-2 rounded" value={actionFilter} onChange={e => setActionFilter(e.target.value)}>
              <option value="ALL">{t('전체 액션')}</option>
              <option value="CREATE">{t('생성 (CREATE)')}</option>
              <option value="UPDATE">{t('수정 (UPDATE)')}</option>
              <option value="DELETE">{t('삭제 (DELETE)')}</option>
            </select>
            <input 
              type="text" 
              placeholder={t('실시간 통합 검색 (이름, 전표번호 등)')}
              className="border p-2 rounded flex-1 min-w-[200px]"
              value={searchKeyword}
              onChange={e => setSearchKeyword(e.target.value)}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left text-gray-500 dark:text-neutral-400">
              <thead className="text-xs text-gray-700 dark:text-neutral-300 uppercase bg-gray-50">
                <tr>
                  <th className="px-4 py-3">{t('작업 일시')}</th>
                  <th className="px-4 py-3">{t('작업자')}</th>
                  <th className="px-4 py-3">{t('지점명')}</th>
                  <th className="px-4 py-3">{t('모듈')}</th>
                  <th className="px-4 py-3">{t('액션')}</th>
                  <th className="px-4 py-3">{t('대상 문서 ID')}</th>
                </tr>
              </thead>
              <tbody>
                {logs.map(log => (
                  <tr key={log.id} className="bg-white dark:bg-neutral-950 border-b hover:bg-gray-50">
                    <td className="px-4 py-3">{formatTime(log.created_at)}</td>
                    <td className="px-4 py-3 font-medium text-gray-900 dark:text-neutral-100">{log.user_name} ({log.user_rank})</td>
                    <td className="px-4 py-3">{log.branch_code}</td>
                    <td className="px-4 py-3">{log.module}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded-full text-xs font-semibold ${log.action === 'DELETE' ? 'bg-red-100 text-red-800' : log.action === 'CREATE' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800 dark:text-neutral-200'}`}>
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{log.document_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {hasMore && (
            <div className="mt-4 text-center">
              <button 
                onClick={handleLoadMore} 
                disabled={isLoadingMore}
                className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 disabled:opacity-50"
              >
                {isLoadingMore ? t('로딩중...') : t('더보기 (Load More)')}
              </button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
