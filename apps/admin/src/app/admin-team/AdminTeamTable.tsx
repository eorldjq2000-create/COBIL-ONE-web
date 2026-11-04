'use client';

import { Shield, ShieldAlert, ShieldOff, KeyRound } from 'lucide-react';
import { formatKstDate } from '@/lib/kst';
import { AdminMember } from './adminTeamActions';

interface AdminTeamTableProps {
  admins: AdminMember[];
  isLoading: boolean;
  onResetMfa: (user: AdminMember) => void;
  onDemoteAdmin: (user: AdminMember) => void;
}

export function AdminTeamTable({
  admins,
  isLoading,
  onResetMfa,
  onDemoteAdmin,
}: AdminTeamTableProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 overflow-hidden">
      <div className="overflow-x-auto min-h-[400px]">
        <table className="w-full min-w-[600px] text-left text-sm whitespace-nowrap">
          <thead className="bg-neutral-50 dark:bg-neutral-900/80 border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="font-semibold py-4 px-6 text-neutral-500">팀원 정보</th>
              <th className="font-semibold py-4 px-6 text-neutral-500">역할(Role)</th>
              <th className="font-semibold py-4 px-6 text-neutral-500">가입일시</th>
              <th className="font-semibold py-4 px-6 text-neutral-500 text-right">제어</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {isLoading ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Shield className="w-8 h-8 text-neutral-300 animate-pulse" />
                    데이터를 불러오는 중입니다...
                  </div>
                </td>
              </tr>
            ) : admins.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                  조회된 관리자 팀원이 없습니다.
                </td>
              </tr>
            ) : (
              admins.map((admin) => (
                <tr key={admin.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30 transition-colors">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400 font-bold border border-indigo-200 dark:border-indigo-800/50">
                        {(admin.user_name || admin.email || 'A').charAt(0).toUpperCase()}
                      </div>
                      <div className="flex flex-col">
                        <span className="font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                          {admin.user_name || '이름 없음'}
                          {admin.email === 'eorldjq2000@gmail.com' && (
                            <span className="px-2 py-0.5 bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-400 text-[10px] rounded-full uppercase tracking-wider font-extrabold border border-yellow-200 dark:border-yellow-800/50">
                              Team Leader (대표)
                            </span>
                          )}
                        </span>
                        <span className="text-sm text-neutral-500 dark:text-neutral-400">{admin.email}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 dark:bg-indigo-900/20 dark:text-indigo-400 dark:border-indigo-900/50">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Admin (시스템 관리자)
                    </span>
                  </td>
                  <td className="px-6 py-4 text-neutral-500 dark:text-neutral-400">
                    {formatKstDate(admin.joined_at || admin.created_at, 'dots') || '-'}
                  </td>
                  <td className="px-6 py-4 text-right">
                    {admin.email !== 'eorldjq2000@gmail.com' ? (
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => onResetMfa(admin)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:hover:bg-amber-900/40 dark:text-amber-400 rounded-lg text-xs font-bold transition-colors"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          2차인증 초기화
                        </button>
                        <button
                          onClick={() => onDemoteAdmin(admin)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-900/20 dark:hover:bg-red-900/40 dark:text-red-400 rounded-lg text-xs font-bold transition-colors"
                        >
                          <ShieldOff className="w-3.5 h-3.5" />
                          팀원 강등(제외)
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-neutral-400 font-medium px-2 py-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg">
                        제어 불가 (마스터)
                      </span>
                    )}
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
