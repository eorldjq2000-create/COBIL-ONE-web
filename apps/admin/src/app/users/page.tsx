'use client';

import { db } from '@/lib/firebase';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { logAdminAction } from '@/lib/auditLogger';
import { exportToCsv } from '@/lib/exportCsv';
import { Search, ShieldAlert, Star, Ban, Shield, ShieldOff, Building2, Download, ArrowUpDown } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import SubscriptionAdjustModal from '@/components/SubscriptionAdjustModal';
import { useUsersAdmin } from '@/hooks/useUsersAdmin';
import { formatKstDate } from '@/lib/kst';

export default function AdminUsers() {
  const { appUser, currentUser } = useAuth();
  const {
    filteredUsers,
    isLoading,
    searchTerm,
    setSearchTerm,
    filterPremium,
    setFilterPremium,
    filterBlocked,
    setFilterBlocked,
    sortConfig,
    isAdjustModalOpen,
    setIsAdjustModalOpen,
    adjustTarget,
    setAdjustTarget,
    handleSort,
    handleUpdateUser,
  } = useUsersAdmin();

  const handleAssignCompany = async (user: any) => {
    const code = window.prompt(`[${user.user_name || '이름 없음'}] 회원을 편입시킬 '회사 식별 코드'를 입력하세요:`);
    if (!code) return;
    try {
      const companyRef = doc(db, 'Companies', code);
      const companySnap = await getDoc(companyRef);
      
      if (!companySnap.exists()) {
        toast.error('존재하지 않는 회사 코드입니다.');
        return;
      }
      
      const companyData = companySnap.data();

      // 인원 제한 체크
      const maxStaff = companyData.maxStaff || 1;
      const usersQuery = query(collection(db, "Users"), where("company_code", "==", companySnap.id));
      const usersSnap = await getDocs(usersQuery);
      
      if (usersSnap.size >= maxStaff) {
        toast.error(`해당 기업은 직원 수 한도(${maxStaff}명)에 도달하여 더 이상 편입시킬 수 없습니다.`);
        return;
      }
      
      if (confirm(`정말로 이 회원을 [${companyData.company_name}] 기업의 소속 직원으로 편입시키시겠습니까?`)) {
        await handleUpdateUser(user.id, {
          company_code: companySnap.id,
          company_name: companyData.company_name,
          role: "staff",
          planType: null,
          permission_level: 1,
          rank: "사원"
        });
        await logAdminAction('ASSIGN_COMPANY', user.id, `${user.email} 회원을 ${companyData.company_name} 소속으로 편입`);
      }
    } catch (err) {
      console.error('Failed to assign company', err);
      toast.error('기업 소속 처리에 실패했습니다.');
    }
  };

  const handleCreateCompanyForUser = async (user: any) => {
    const companyName = window.prompt(`[${user.user_name || '이름 없음'}] 회원에게 개설해줄 '새로운 회사 이름'을 입력하세요:`);
    if (!companyName) return;

    try {
      if (!confirm(`정말로 이 회원에게 [${companyName}] 회사를 개설하고 대표(CEO)로 승격시키시겠습니까?`)) return;

      const companyCode = Math.random().toString(36).substring(2, 10).toUpperCase();
      
      const token = await currentUser?.getIdToken();
      const response = await fetch('/api/admin/create-company', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          userId: user.id,
          userEmail: user.email,
          companyName,
          companyCode
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Failed to create company');
      }

      await logAdminAction('CREATE_COMPANY_FOR_USER', user.id, `${user.email} 회원에게 ${companyName}(${companyCode}) 회사 개설 및 대표 승격`);
      toast.success(`성공적으로 [${companyName}] 회사가 개설되었습니다.`);
    } catch (err) {
      console.error('Failed to create company', err);
      toast.error('회사 개설에 실패했습니다.');
    }
  };

  // The original handlePlanChange is removed since it's replaced by the API
  const handleOpenAdjustModal = (user: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setAdjustTarget(user);
    setIsAdjustModalOpen(true);
  };

  const handleExportCsv = () => {
    const headers = ['id', 'user_name', 'email', 'role', 'planType', 'subscription_status', 'company_name', 'joined_at', 'marketing_consent', 'marketing_consent_date'];
    exportToCsv('users_export.csv', filteredUsers, headers);
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white">회원 관리 (개인)</h1>

      <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input 
            type="text" 
            placeholder="이메일 또는 ID 검색..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
          />
        </div>
        
        <div className="flex gap-4">
          <label htmlFor="filter-premium-users" className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer">
            <input 
              id="filter-premium-users"
              type="checkbox" 
              checked={filterPremium}
              onChange={(e) => setFilterPremium(e.target.checked)}
              className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
            />
            <span>유료 회원만</span>
          </label>
          <label htmlFor="filter-blocked-users" className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer">
            <input 
              id="filter-blocked-users"
              type="checkbox" 
              checked={filterBlocked}
              onChange={(e) => setFilterBlocked(e.target.checked)}
              className="rounded text-red-600 focus:ring-red-500 h-4 w-4"
            />
            <span>정지 회원만</span>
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

      <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 overflow-hidden">
        <div className="overflow-x-auto h-[600px]">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-neutral-800">
            <thead className="bg-gray-50 dark:bg-neutral-800">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => handleSort('name')}>
                  <div className="flex items-center gap-1">유저 정보 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => handleSort('joined_at')}>
                  <div className="flex items-center gap-1">가입일 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => handleSort('plan')}>
                  <div className="flex items-center gap-1">상태 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => handleSort('role')}>
                  <div className="flex items-center gap-1">권한 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">제어</th>
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-neutral-900 divide-y divide-gray-200 dark:divide-neutral-800">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                    데이터를 불러오는 중입니다...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                    검색 결과가 없습니다.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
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
                              onClick={(e) => handleOpenAdjustModal(user, e)}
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
                        {user.role !== 'master' && user.id !== appUser?.uid && user.email !== 'eorldjq2000@gmail.com' && (
                          <button
                            onClick={async () => {
                              const isAdmin = user.role === 'admin';
                              const action = isAdmin ? '관리자 팀원에서 제외' : '관리자 팀원으로 임명';
                              if(confirm(`이 계정을 ${action} 하시겠습니까?`)) {
                                try {
                                  const token = await currentUser?.getIdToken();
                                  if (!token) {
                                    toast.error('인증 토큰을 찾을 수 없습니다.');
                                    return;
                                  }

                                  const response = await fetch('/api/admin/user-role', {
                                    method: 'POST',
                                    headers: {
                                      'Content-Type': 'application/json',
                                      'Authorization': `Bearer ${token}`,
                                    },
                                    body: JSON.stringify({
                                      targetUid: user.id,
                                      promote: !isAdmin,
                                    }),
                                  });

                                  if (!response.ok) {
                                    const errData = await response.json().catch(() => ({}));
                                    throw new Error(errData.error || '권한 변경 실패');
                                  }

                                  await logAdminAction(isAdmin ? 'DEMOTE_ADMIN' : 'PROMOTE_ADMIN', user.id, `${user.email} 계정을 ${action} 처리함`);
                                  toast.success(`성공적으로 ${action} 처리되었습니다.`);
                                } catch(e: any) {
                                  console.error('Failed to change user role', e);
                                  toast.error(e.message || '권한 변경 중 오류가 발생했습니다.');
                                }
                              }
                            }}
                            className={`${user.role === 'admin' ? 'text-indigo-600 bg-indigo-50' : 'text-gray-400 bg-gray-50 dark:bg-neutral-800'} hover:opacity-80 p-2 rounded-lg`}
                            title={user.role === 'admin' ? "관리자 제외" : "관리자 임명"}
                          >
                            {user.role === 'admin' ? <ShieldOff className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
                          </button>
                        )}
                        {(user.role !== 'admin' && user.role !== 'master' && user.email !== 'eorldjq2000@gmail.com') && (
                          <>
                            <button 
                              onClick={async () => {
                                const isBlocked = user.is_blocked;
                                const action = isBlocked ? '정지 해제' : '정지';
                                if(confirm(`이 계정을 ${action} 하시겠습니까?`)) {
                                  await handleUpdateUser(user.id, { is_blocked: !isBlocked });
                                  await logAdminAction(isBlocked ? 'UNBAN_USER' : 'BAN_USER', user.id, `${user.email} 계정을 ${action} 처리함`);
                                }
                              }}
                              className={`${user.is_blocked ? 'text-green-600 bg-green-50 dark:bg-green-900/40 dark:text-green-400' : 'text-red-600 bg-red-50 dark:bg-red-900/40 dark:text-red-400'} hover:opacity-80 p-2 rounded-lg`}
                              title={user.is_blocked ? "계정 정지 해제" : "계정 정지"}
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleAssignCompany(user)}
                              className="text-blue-600 bg-blue-50 hover:opacity-80 p-2 rounded-lg"
                              title="기업에 소속시키기"
                            >
                              <Building2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleCreateCompanyForUser(user)}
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
      
      {/* Subscription Adjust Modal */}
      <SubscriptionAdjustModal
        isOpen={isAdjustModalOpen}
        onClose={() => setIsAdjustModalOpen(false)}
        targetData={adjustTarget}
        targetType="user"
      />
    </div>
  );
}
