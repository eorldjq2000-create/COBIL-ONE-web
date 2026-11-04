"use client"

import React from 'react'
import { Search, Download } from 'lucide-react'

interface CompanySearchAndFiltersProps {
  searchTerm: string
  setSearchTerm: (v: string) => void
  filterPremium: boolean
  setFilterPremium: (v: boolean) => void
  filterExpiring: boolean
  setFilterExpiring: (v: boolean) => void
  filterExpired: boolean
  setFilterExpired: (v: boolean) => void
  handleExportCsv: () => void
}

export default function CompanySearchAndFilters({
  searchTerm,
  setSearchTerm,
  filterPremium,
  setFilterPremium,
  filterExpiring,
  setFilterExpiring,
  filterExpired,
  setFilterExpired,
  handleExportCsv
}: CompanySearchAndFiltersProps) {
  return (
    <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="relative flex-1 max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
        <input 
          type="text" 
          placeholder="기업명, 식별 코드, 대표자 이메일 검색..." 
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none text-neutral-850 dark:text-neutral-200 bg-white"
        />
      </div>
      
      <div className="flex gap-4 items-center flex-wrap">
        <label htmlFor="filter-company-premium" className="flex items-center space-x-2 text-sm font-medium text-gray-700 cursor-pointer">
          <input 
            id="filter-company-premium"
            type="checkbox" 
            checked={filterPremium}
            onChange={(e) => setFilterPremium(e.target.checked)}
            className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
          />
          <span>유료 기업만</span>
        </label>
        
        <label htmlFor="filter-company-expiring" className="flex items-center space-x-2 text-sm font-medium text-orange-600 cursor-pointer ml-2">
          <input 
            id="filter-company-expiring"
            type="checkbox" 
            checked={filterExpiring}
            onChange={(e) => setFilterExpiring(e.target.checked)}
            className="rounded text-orange-500 focus:ring-orange-500 h-4 w-4"
          />
          <span>만료 임박 (3일 내)</span>
        </label>
        
        <label htmlFor="filter-company-expired" className="flex items-center space-x-2 text-sm font-medium text-red-600 cursor-pointer ml-2">
          <input 
            id="filter-company-expired"
            type="checkbox" 
            checked={filterExpired}
            onChange={(e) => setFilterExpired(e.target.checked)}
            className="rounded text-red-600 focus:ring-red-500 h-4 w-4"
          />
          <span>만료됨</span>
        </label>

        <button
          onClick={handleExportCsv}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors ml-2"
        >
          <Download className="w-4 h-4" />
          CSV 추출
        </button>
      </div>
    </div>
  )
}
