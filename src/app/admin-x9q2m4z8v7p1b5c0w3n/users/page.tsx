'use client';

import { useState, useEffect, useDeferredValue } from 'react';
import { db } from '@/lib/firebase';
import { collection, getDocs, doc, getDoc, updateDoc, onSnapshot, writeBatch, setDoc, query, where } from 'firebase/firestore';
import { logAdminAction } from '@/lib/auditLogger';
import { exportToCsv } from '@/lib/exportCsv';
import { Search, ShieldAlert, Star, Ban, Shield, ShieldOff, ArrowUp, ArrowDown, Building2, Download } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';

export default function AdminUsers() {
  const { appUser } = useAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [filteredUsers, setFilteredUsers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // Sorting
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>({ key: 'joined_at', direction: 'desc' });
  
  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterPremium, setFilterPremium] = useState(false);
  const [filterBlocked, setFilterBlocked] = useState(false);

  useEffect(() => {
    setIsLoading(true);
    const unsubscribe = onSnapshot(collection(db, 'Users'), (snapshot) => {
      const fetchedUsers: any[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        // 기업 코드가 없거나, 개인용 플랜인 회원만 표시
        if (!data.company_code || data.planType === 'PERSONAL') {
          fetchedUsers.push({ id: docSnap.id, ...data });
        }
      });
      // Sort by joined_at descending if available
      fetchedUsers.sort((a, b) => {
        const aTime = a.joined_at?.seconds || a.created_at?.seconds || 0;
        const bTime = b.joined_at?.seconds || b.created_at?.seconds || 0;
        return bTime - aTime;
      });
      setUsers(fetchedUsers);
      setIsLoading(false);
    }, (error) => {
      console.error('Failed to fetch users', error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const deferredSearchTerm = useDeferredValue(searchTerm);

  useEffect(() => {
    let result = users;
    
    if (deferredSearchTerm) {
      result = result.filter(u => u.email?.toLowerCase().includes(deferredSearchTerm.toLowerCase()) || u.id.includes(deferredSearchTerm));
    }
    
    if (filterPremium) {
      result = result.filter(u => u.subscription_status === 'active' || u.subscriptionStatus === 'ACTIVE');
    }
    
    if (filterBlocked) {
      result = result.filter(u => u.is_blocked === true);
    }
    
    if (sortConfig) {
      result.sort((a, b) => {
        let valA, valB;
        if (sortConfig.key === 'joined_at') {
          valA = a.joined_at?.seconds || a.created_at?.seconds || 0;
          valB = b.joined_at?.seconds || b.created_at?.seconds || 0;
        } else if (sortConfig.key === 'name') {
          valA = (a.user_name || '').toLowerCase();
          valB = (b.user_name || '').toLowerCase();
        } else if (sortConfig.key === 'plan') {
          valA = a.planType || 'FREE';
          valB = b.planType || 'FREE';
        } else if (sortConfig.key === 'role') {
          valA = a.role || 'user';
          valB = b.role || 'user';
        }
        
        if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }

    setFilteredUsers(result);
  }, [users, deferredSearchTerm, filterPremium, filterBlocked, sortConfig]);

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const handleUpdateUser = async (uid: string, updates: any) => {
    try {
      await updateDoc(doc(db, 'Users', uid), updates);
      // onSnapshot이 자동 반영하므로 setUsers 수동 호출 제거
      toast.success('회원 정보가 업데이트 되었습니다.');
    } catch (error) {
      console.error('Update failed', error);
      toast.error('오류가 발생했습니다.');
    }
  };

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
        if (appUser) await logAdminAction(appUser.uid, appUser.email || '', 'ASSIGN_COMPANY', user.id, `${user.email} 회원을 ${companyData.company_name} 소속으로 편입`);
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
      
      const batch = writeBatch(db);
      
      // 1. 새 회사 문서 생성
      const companyRef = doc(db, 'Companies', companyCode);
      batch.set(companyRef, {
        company_name: companyName,
        master_uid: user.id,
        master_email: user.email,
        planType: "FREE",
        subscriptionStatus: "EXPIRED",
        maxStaff: 1,
        created_at: new Date()
      });

      // 2. 유저 정보 업데이트
      const userRef = doc(db, 'Users', user.id);
      batch.update(userRef, {
        company_code: companyCode,
        company_name: companyName,
        role: "master",
        planType: "FREE",
        subscriptionStatus: "EXPIRED",
        subscription_status: "expired",
        permission_level: 99,
        rank: "대표",
        maxStaff: 1
      });

      await batch.commit();

      if (appUser) await logAdminAction(appUser.uid, appUser.email || '', 'CREATE_COMPANY_FOR_USER', user.id, `${user.email} 회원에게 ${companyName}(${companyCode}) 회사 개설 및 대표 승격`);
      toast.success(`성공적으로 [${companyName}] 회사가 개설되었습니다.`);
    } catch (err) {
      console.error('Failed to create company', err);
      toast.error('회사 개설에 실패했습니다.');
    }
  };

  const handlePlanChange = async (user: any, newPlan: string) => {
    const isFree = newPlan === 'FREE';
    const planNameMap: Record<string, string> = {
      FREE: '무료 회원',
      PERSONAL: '개인 플랜',
      COMPANY_5: '기업 5인 플랜',
      COMPANY_10: '기업 10인 플랜',
      COMPANY_15: '기업 15인 플랜',
      COMPANY_UNLIMITED: '기업 무제한 플랜'
    };

    if (!confirm(`이 유저의 등급을 [${planNameMap[newPlan]}]으로 변경하시겠습니까?`)) return;

    let maxStaff = 5;
    if (newPlan === 'COMPANY_10') maxStaff = 10;
    if (newPlan === 'COMPANY_15') maxStaff = 15;
    if (newPlan === 'COMPANY_UNLIMITED') maxStaff = 9999;
    if (newPlan === 'PERSONAL' || newPlan === 'FREE') maxStaff = 1;

    const updates = {
      planType: isFree ? null : newPlan,
      subscription_status: isFree ? 'expired' : 'active',
      subscriptionStatus: isFree ? 'EXPIRED' : 'ACTIVE',
      maxStaff
    };
    
    await handleUpdateUser(user.id, updates);
    if (appUser) await logAdminAction(appUser.uid, appUser.email || '', 'UPDATE_PLAN', user.id, `${user.email} 회원의 등급을 ${newPlan}으로 변경`);

    if (user.company_code) {
      try {
        await updateDoc(doc(db, 'Companies', user.company_code), {
          maxStaff,
          planType: isFree ? null : newPlan,
          subscriptionStatus: isFree ? 'EXPIRED' : 'ACTIVE',
        });
      } catch (err) {
        console.error('Company update failed', err);
      }
    }
  };

  const formatDate = (timestamp: any) => {
    if (!timestamp) return '-';
    // Firestore Timestamp or JS Date string handling
    const date = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp);
    if (isNaN(date.getTime())) return '-';
    return date.toLocaleDateString('ko-KR');
  };

  const handleExportCsv = () => {
    const headers = ['id', 'user_name', 'email', 'role', 'planType', 'subscription_status', 'company_name', 'joined_at'];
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
          <label className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer">
            <input 
              type="checkbox" 
              checked={filterPremium}
              onChange={(e) => setFilterPremium(e.target.checked)}
              className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
            />
            <span>유료 회원만</span>
          </label>
          <label className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer">
            <input 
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
        <div className="overflow-x-auto min-h-[600px]">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-neutral-800">
            <thead className="bg-gray-50 dark:bg-neutral-800">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-800" onClick={() => handleSort('name')}>
                  <div className="flex items-center">
                    유저 정보
                    {sortConfig?.key === 'name' && (sortConfig.direction === 'asc' ? <ArrowUp className="w-3 h-3 ml-1" /> : <ArrowDown className="w-3 h-3 ml-1" />)}
                  </div>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-800" onClick={() => handleSort('joined_at')}>
                  <div className="flex items-center">
                    가입일
                    {sortConfig?.key === 'joined_at' && (sortConfig.direction === 'asc' ? <ArrowUp className="w-3 h-3 ml-1" /> : <ArrowDown className="w-3 h-3 ml-1" />)}
                  </div>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-800" onClick={() => handleSort('plan')}>
                  <div className="flex items-center">
                    상태
                    {sortConfig?.key === 'plan' && (sortConfig.direction === 'asc' ? <ArrowUp className="w-3 h-3 ml-1" /> : <ArrowDown className="w-3 h-3 ml-1" />)}
                  </div>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-800" onClick={() => handleSort('role')}>
                  <div className="flex items-center">
                    권한
                    {sortConfig?.key === 'role' && (sortConfig.direction === 'asc' ? <ArrowUp className="w-3 h-3 ml-1" /> : <ArrowDown className="w-3 h-3 ml-1" />)}
                  </div>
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
                      <div className="flex flex-col">
                        <span className="text-sm font-medium text-gray-900 dark:text-white">
                          {user.user_name || '이름 없음'} <span className="text-gray-500 dark:text-gray-400 font-normal">({user.email || '이메일 없음'})</span>
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400">{user.id}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                      {formatDate(user.joined_at || user.created_at)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {user.is_blocked ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                          정지됨
                        </span>
                      ) : (
                        <select
                          value={user.planType || (user.subscription_status === 'active' || user.subscriptionStatus === 'ACTIVE' ? 'PERSONAL' : 'FREE')}
                          onChange={(e) => handlePlanChange(user, e.target.value)}
                          className={`text-xs font-medium rounded-full px-2 py-1 outline-none cursor-pointer border focus:ring-2 focus:ring-indigo-500 ${
                            user.subscription_status === 'active' || user.subscriptionStatus === 'ACTIVE'
                              ? 'bg-green-50 dark:bg-green-900/40 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800' 
                              : 'bg-gray-50 dark:bg-neutral-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-neutral-700'
                          }`}
                        >
                          <option value="FREE">무료 회원</option>
                          <option value="PERSONAL">개인 플랜</option>
                          <option value="COMPANY_5">기업 5인 플랜</option>
                          <option value="COMPANY_10">기업 10인 플랜</option>
                          <option value="COMPANY_15">기업 15인 플랜</option>
                          <option value="COMPANY_UNLIMITED">기업 무제한 플랜</option>
                        </select>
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
                                  const batch = writeBatch(db);
                                  if (isAdmin) {
                                    // Demote
                                    batch.delete(doc(db, 'Admins', user.id));
                                    batch.update(doc(db, 'Users', user.id), { role: 'user' });
                                  } else {
                                    // Promote
                                    batch.set(doc(db, 'Admins', user.id), { email: user.email, created_at: new Date() });
                                    batch.update(doc(db, 'Users', user.id), { role: 'admin' });
                                  }
                                  await batch.commit();
                                  if (appUser) await logAdminAction(appUser.uid, appUser.email || '', isAdmin ? 'DEMOTE_ADMIN' : 'PROMOTE_ADMIN', user.id, `${user.email} 계정을 ${action} 처리함`);
                                  toast.success(`성공적으로 ${action} 처리되었습니다.`);
                                } catch(e) {
                                  toast.error('권한 변경 중 오류가 발생했습니다.');
                                }
                              }
                            }}
                            className={`${user.role === 'admin' ? 'text-indigo-600 bg-indigo-50' : 'text-gray-400 bg-gray-50 dark:bg-neutral-800'} hover:opacity-80 p-2 rounded-lg`}
                            title={user.role === 'admin' ? "관리자 제외" : "관리자 임명"}
                          >
                            {user.role === 'admin' ? <ShieldOff className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
                          </button>
                        )}
                        <button 
                          onClick={async () => {
                            const isBlocked = user.is_blocked;
                            const action = isBlocked ? '정지 해제' : '정지';
                            if(confirm(`이 계정을 ${action} 하시겠습니까?`)) {
                              await handleUpdateUser(user.id, { is_blocked: !isBlocked });
                              if (appUser) await logAdminAction(appUser.uid, appUser.email || '', isBlocked ? 'UNBAN_USER' : 'BAN_USER', user.id, `${user.email} 계정을 ${action} 처리함`);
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
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
