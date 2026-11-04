"use client"

import React from 'react'
import { Users, Mail, ShieldCheck } from 'lucide-react'
import CompanyDemoModeToggle from './CompanyDemoModeToggle'
import CompanyDocAiPilotToggle from './CompanyDocAiPilotToggle'

interface CompanyInfoTabProps {
  company: any
  companyMembers: any[]
  masterUser: any
}

export default function CompanyInfoTab({
  company,
  companyMembers,
  masterUser
}: CompanyInfoTabProps) {
  return (
    <div className="space-y-4 text-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/70 dark:border-neutral-800 flex items-center justify-between">
        <div>
          <h4 className="font-bold text-sm text-neutral-900 dark:text-white">{company.company_name}</h4>
          <p className="text-neutral-500 font-mono text-[11px] mt-0.5">코드: {company.id}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`px-2.5 py-1 font-bold rounded-lg border ${
            company.branch_isolation
              ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900'
              : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700'
          }`}>
            지점 격리: {company.branch_isolation ? '켜짐' : '꺼짐'}
          </span>
          <span className="px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 font-bold rounded-lg border border-indigo-100 dark:border-indigo-900">
            총 {companyMembers.length}명 소속
          </span>
        </div>
      </div>

      <CompanyDemoModeToggle companyCode={company.id} companyName={company.company_name} />
      <CompanyDocAiPilotToggle companyCode={company.id} companyName={company.company_name} />

      <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/70 dark:border-neutral-800 space-y-3">
        <h5 className="font-bold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
          <Users className="w-4 h-4 text-indigo-500" /> 사원 리스트 ({companyMembers.length}명)
        </h5>
        
        {companyMembers.length === 0 ? (
          <p className="text-neutral-400 italic py-2">등록된 소속 사원이 없습니다.</p>
        ) : (
          <div className="max-h-48 overflow-y-auto border border-neutral-100 dark:border-neutral-800 rounded-xl divide-y divide-neutral-100 dark:divide-neutral-800 custom-scrollbar">
            {companyMembers.map((member: any) => {
              const displayRank = member.rank || member.position || (member.role === 'master' ? '대표' : '사원');
              return (
                <div key={member.id || member.uid} className="p-3 flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-neutral-850 transition-colors">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-neutral-900 dark:text-neutral-100">{member.user_name || '사원'}</span>
                    <span className="text-neutral-400 font-mono text-[11px] flex items-center gap-1">
                      <Mail className="w-3 h-3" /> {member.email}
                    </span>
                  </div>
                  <span className="bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded text-[11px] font-bold border border-blue-200 dark:border-blue-800">
                    {displayRank}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  )
}
