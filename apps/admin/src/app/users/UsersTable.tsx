'use client';

import React from 'react';
import { ArrowUpDown, ShieldAlert, Shield, ShieldOff, Ban, Building2, Star } from 'lucide-react';
import { formatKstDate } from '@/lib/kst';

interface UsersTableProps {
  users: any[];
  isLoading: boolean;
  currentUserId?: string;
  onSort: (field: string) => void;
  onOpenAdjustModal: (user: any, e: React.MouseEvent) => void;
  onToggleAdminRole: (user: any) => void;
  onToggleBlock: (user: any) => void;
  onAssignCompany: (user: any) => void;
  onCreateCompany: (user: any) => void;
}

export function UsersTable({
  users,
  isLoading,
  currentUserId,
  onSort,
  onOpenAdjustModal,
  onToggleAdminRole,
  onToggleBlock,
  onAssignCompany,
  onCreateCompany,
}: UsersTableProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 overflow-hidden">
      <div className="overflow-x-auto h-[600px]">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-neutral-800">
          <thead className="bg-gray-50 dark:bg-neutral-800">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => onSort('name')}>
                <div className="flex items-center gap-1">유저 정보 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => onSort('joined_at')}>
                <div className="flex items-center gap-1">가입일 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => onSort('plan')}>
                <div className="flex items-center gap-1">상태 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => onSort('role')}>
                <div className="flex items-center gap-1">권한 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">제어</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-neutral-900 divide-y divide-gray-200 dark:divide-neutral-800">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">데이터를 불러오는 중입니다...</td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">검색 결과가 없습니다.</td>
              </tr>
            ) : (
              users.map((user) => (
                <tr key={user.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex flex-col gap-1 items-start">
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {user.user_name || '이름 없음'} <span className="text-gray-500 dark:text-gray-400 font-normal">({user.email || '이메일 없음'})</span>
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">{user.id}{(user.branch || user.branch_uid) ? ` · 지점: ${user.branch || '-'}${user.branch_uid ? ` (${user.branch_uid})` : ''}` : ''}</span>
                      {user.marketing_consent !== undefined && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-sm border ${user.marketing_consent ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/40 dark:text-green-400 dark:border-green-800' : 'bg-gray-50 text-gray-500 border-gray-200 dark:bg-neutral-800 dark:text-gray-400 dark:border-neutral-700'}`}>
                          마케팅 {user.marketing_consent ? '동의' : '미동의'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                    {formatKstDate(user.joined_at || user.created_at, 'dots') || '-'}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {user.is_blocked ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                        정지됨
                      </span>
                    ) : (
                      <div className="flex flex-col gap-1 items-start">
                        <div className="flex items-center gap-2">
                          <span className={`text-xs font-bold px-2 py-1 rounded-full border ${
                            user.subscription_status === 'active' || user.subscriptionStatus === 'ACTIVE'
                              ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/40 dark:text-green-400 dark:border-green-800'
                              : 'bg-gray-50 text-gray-700 border-gray-200 dark:bg-neutral-800 dark:text-gray-300 dark:border-neutral-700'
                          }`}>
                            {user.planType || (user.subscription_status === 'active' || user.subscriptionStatus === 'ACTIVE' ? 'PERSONAL' : 'FREE')} 
                            {user.billingCycle === 'MONTHLY' ? ' (월간)' : ''}
                          </span>
                          <button
                            onClick={(e) => onOpenAdjustModal(user, e)}
                            className="text-[10px] bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-400 px-2 py-1 rounded transition-colors"
                          >
                            구독 변경
                          </button>
                        </div>
                        <div className="text-[11px] text-gray-400 pl-1">
                          만료일: {formatKstDate(user.subscription_end_date, 'dots') || '-'}
                        </div>
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                    {user.role === 'admin' ? (
                      <span className="inline-flex items-center text-indigo-600 font-semibold"><ShieldAlert className="w-4 h-4 mr-1"/> Admin</span>
                    ) : 'User'}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                    <div className="flex justify-end space-x-2">
                      {user.role !== 'master' && user.id !== currentUserId && user.email !== 'eorldjq2000@gmail.com' && (
                        <button
                          onClick={() => onToggleAdminRole(user)}
                          className={`${user.role === 'admin' ? 'text-indigo-600 bg-indigo-50' : 'text-gray-400 bg-gray-50 dark:bg-neutral-800'} hover:opacity-80 p-2 rounded-lg`}
                          title={user.role === 'admin' ? "관리자 제외" : "관리자 임명"}
                        >
                          {user.role === 'admin' ? <ShieldOff className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
                        </button>
                      )}
                      {(user.role !== 'admin' && user.role !== 'master' && user.email !== 'eorldjq2000@gmail.com') && (
                        <>
                          <button 
                            onClick={() => onToggleBlock(user)}
                            className={`${user.is_blocked ? 'text-green-600 bg-green-50 dark:bg-green-900/40 dark:text-green-400' : 'text-red-600 bg-red-50 dark:bg-red-900/40 dark:text-red-400'} hover:opacity-80 p-2 rounded-lg`}
                            title={user.is_blocked ? "계정 정지 해제" : "계정 정지"}
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => onAssignCompany(user)}
                            className="text-blue-600 bg-blue-50 hover:opacity-80 p-2 rounded-lg"
                            title="기업에 소속시키기"
                          >
                            <Building2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => onCreateCompany(user)}
                            className="text-purple-600 bg-purple-50 hover:opacity-80 p-2 rounded-lg"
                            title="새로운 회사 개설해주기 (대표 승격)"
                          >
                            <Star className="w-4 h-4" />
                          </button>
                        </>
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
