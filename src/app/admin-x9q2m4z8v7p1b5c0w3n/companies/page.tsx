'use client';

import React, { useState, useEffect, useDeferredValue } from 'react';
import { db } from '@/lib/firebase';
import { collection, doc, updateDoc, onSnapshot, writeBatch, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { Search, Building2, ChevronDown, ChevronUp, Users, Ban, UserMinus, Trash2, Download, Edit2, Archive } from 'lucide-react';
import { toast } from 'sonner';
import { exportToCsv } from '@/lib/exportCsv';
import { RankWeight, useAuth } from '@/contexts/AuthContext';
import { logAdminAction } from '@/lib/auditLogger';

export default function AdminCompanies() {
  const [companies, setCompanies] = useState<any[]>([]);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [filteredCompanies, setFilteredCompanies] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const { appUser } = useAuth();
  
  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterPremium, setFilterPremium] = useState(false);

  useEffect(() => {
    setIsLoading(true);
    const unsubscribeCompanies = onSnapshot(collection(db, 'Companies'), (snapshot) => {
      const fetchedCompanies: any[] = [];
      
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.planType !== 'PERSONAL' && data.status !== 'DELETED') {
          fetchedCompanies.push({ id: docSnap.id, ...data });
        }
      });

      // Sort by created_at descending if available
      fetchedCompanies.sort((a, b) => {
        const aTime = a.created_at?.seconds || 0;
        const bTime = b.created_at?.seconds || 0;
        return bTime - aTime;
      });
      
      setCompanies(fetchedCompanies);
      setIsLoading(false);
    }, (error) => {
      console.error('Failed to fetch companies', error);
      setIsLoading(false);
    });

    const unsubscribeUsers = onSnapshot(collection(db, 'Users'), (snapshot) => {
      const fetchedUsers: any[] = [];
      snapshot.forEach(docSnap => {
        fetchedUsers.push({ id: docSnap.id, ...docSnap.data() });
      });
      setAllUsers(fetchedUsers);
    });

    return () => {
      unsubscribeCompanies();
      unsubscribeUsers();
    };
  }, []);

  const deferredSearchTerm = useDeferredValue(searchTerm);

  useEffect(() => {
    let result = companies;
    
    if (deferredSearchTerm) {
      result = result.filter(c => 
        c.company_name?.toLowerCase().includes(deferredSearchTerm.toLowerCase()) || 
        c.id.includes(deferredSearchTerm) ||
        c.master_email?.toLowerCase().includes(deferredSearchTerm.toLowerCase())
      );
    }
    
    if (filterPremium) {
      result = result.filter(c => c.subscriptionStatus === 'ACTIVE');
    }
    
    setFilteredCompanies(result);
  }, [companies, deferredSearchTerm, filterPremium]);

  const handleUpdateCompany = async (companyId: string, updates: any) => {
    try {
      await updateDoc(doc(db, 'Companies', companyId), updates);
      toast.success('기업 정보가 업데이트 되었습니다.');
    } catch (error) {
      console.error('Update failed', error);
      toast.error('오류가 발생했습니다.');
    }
  };

  const handleUpdateUser = async (uid: string, updates: any) => {
    try {
      await updateDoc(doc(db, 'Users', uid), updates);
      toast.success('회원 정보가 업데이트 되었습니다.');
    } catch (error) {
      console.error('Update failed', error);
      toast.error('오류가 발생했습니다.');
    }
  };

  const handlePlanChange = async (company: any, newPlan: string) => {
    const isFree = newPlan === 'FREE';
    const planNameMap: Record<string, string> = {
      FREE: '체험판/무료',
      COMPANY_5: '기업 5인 플랜',
      COMPANY_10: '기업 10인 플랜',
      COMPANY_15: '기업 15인 플랜',
      COMPANY_UNLIMITED: '기업 무제한 플랜'
    };

    if (!confirm(`[${company.company_name}] 기업의 요금제를 [${planNameMap[newPlan]}]으로 변경하시겠습니까?\n마스터 계정의 한도도 함께 변경됩니다.`)) return;

    let maxStaff = 5;
    if (newPlan === 'COMPANY_10') maxStaff = 10;
    if (newPlan === 'COMPANY_15') maxStaff = 15;
    if (newPlan === 'COMPANY_UNLIMITED') maxStaff = 9999;
    if (newPlan === 'FREE') maxStaff = 1; // 체험판 기본

    const companyUpdates = {
      planType: isFree ? null : newPlan,
      subscriptionStatus: isFree ? 'EXPIRED' : 'ACTIVE',
      maxStaff
    };
    
    // Update Company Doc
    await handleUpdateCompany(company.id, companyUpdates);

    // Update Master User Doc
    if (company.master_uid) {
      try {
        await updateDoc(doc(db, 'Users', company.master_uid), {
          planType: isFree ? null : newPlan,
          subscriptionStatus: isFree ? 'EXPIRED' : 'ACTIVE',
          subscription_status: isFree ? 'expired' : 'active',
          maxStaff
        });
      } catch (err) {
        console.error('Master user update failed', err);
      }
    }
  };

  const handleEditCompanyName = async (e: React.MouseEvent, company: any) => {
    e.stopPropagation();
    const newName = window.prompt(`[${company.company_name}] 기업의 새로운 이름을 입력하세요:`, company.company_name);
    if (!newName || newName.trim() === '' || newName === company.company_name) return;

    try {
      const batch = writeBatch(db);
      // 1. Update Company
      batch.update(doc(db, 'Companies', company.id), { company_name: newName.trim() });
      
      // 2. Update all users in this company
      const companyUsers = allUsers.filter(u => u.company_code === company.id);
      for (const user of companyUsers) {
        batch.update(doc(db, 'Users', user.id), { company_name: newName.trim() });
      }
      
      await batch.commit();
      if (appUser) await logAdminAction(appUser.uid, appUser.email || '', 'UPDATE_COMPANY_NAME', company.id, `${company.company_name} -> ${newName.trim()} 이름 변경`);
      toast.success('기업 이름이 성공적으로 변경되었습니다.');
    } catch (error) {
      console.error('Update company name failed', error);
      toast.error('이름 변경에 실패했습니다.');
    }
  };

  const handleExportCsv = () => {
    const headers = ['id', 'company_name', 'master_email', 'planType', 'subscriptionStatus', 'maxStaff', 'created_at'];
    exportToCsv('companies_export.csv', filteredCompanies, headers);
  };

  const formatDate = (timestamp: any) => {
    if (!timestamp) return '-';
    const date = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp);
    if (isNaN(date.getTime())) return '-';
    return date.toLocaleDateString('ko-KR');
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">기업 관리</h1>

      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input 
            type="text" 
            placeholder="기업명, 식별 코드, 대표자 이메일 검색..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
          />
        </div>
        
        <div className="flex gap-4">
          <label className="flex items-center space-x-2 text-sm font-medium text-gray-700 cursor-pointer">
            <input 
              type="checkbox" 
              checked={filterPremium}
              onChange={(e) => setFilterPremium(e.target.checked)}
              className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4"
            />
            <span>유료 기업만</span>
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
            <thead className="bg-gray-50 dark:bg-neutral-800/50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">기업 정보</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">대표자 계정</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">생성일</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">요금제 한도</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">제어</th>
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-neutral-900 divide-y divide-gray-200 dark:divide-neutral-800">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                    데이터를 불러오는 중입니다...
                  </td>
                </tr>
              ) : filteredCompanies.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                    등록된 기업이 없습니다.
                  </td>
                </tr>
              ) : (
                filteredCompanies.map((company) => {
                  let companyUsers = allUsers.filter(u => u.company_code === company.id);
                  // Sort users by rank
                  companyUsers.sort((a, b) => {
                    const rankA = a.rank || (a.role === 'master' ? '대표' : '사원');
                    const rankB = b.rank || (b.role === 'master' ? '대표' : '사원');
                    return (RankWeight[rankB as keyof typeof RankWeight] || 1) - (RankWeight[rankA as keyof typeof RankWeight] || 1);
                  });
                  
                  const masterUser = allUsers.find(u => u.uid === company.master_uid);
                  const emailToShow = company.master_email || masterUser?.email || '이메일 없음';
                  const isExpanded = expandedId === company.id;
                  
                  const currentPlanType = company.planType || masterUser?.planType || 'FREE';
                  const currentSubStatus = company.subscriptionStatus || masterUser?.subscriptionStatus || 'EXPIRED';

                  return (
                    <React.Fragment key={company.id}>
                      <tr className="hover:bg-gray-50 dark:hover:bg-neutral-800/50 cursor-pointer" onClick={() => setExpandedId(isExpanded ? null : company.id)}>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                              <Building2 className="w-4 h-4" />
                            </div>
                            <div className="flex flex-col">
                              <span className="font-bold text-gray-900 dark:text-white flex items-center">
                                {company.company_name || '이름 없음'}
                                <button 
                                  onClick={(e) => handleEditCompanyName(e, company)}
                                  className="ml-2 text-gray-400 hover:text-indigo-600 transition-colors"
                                  title="회사명 변경"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                {company.is_blocked && (
                                  <span className="ml-2 px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-600">
                                    정지됨
                                  </span>
                                )}
                              </span>
                              <span className="text-xs text-gray-500 mt-1">Code: {company.id}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="text-sm text-gray-900 dark:text-gray-100">{emailToShow}</span>
                            <span className="text-xs text-gray-500 dark:text-gray-400">UID: {company.master_uid?.substring(0, 8)}...</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                          {formatDate(company.created_at)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap" onClick={e => e.stopPropagation()}>
                          <select
                            value={currentPlanType}
                            onChange={(e) => handlePlanChange(company, e.target.value)}
                            className={`text-xs font-medium rounded-full px-2 py-1 outline-none cursor-pointer border focus:ring-2 focus:ring-indigo-500 ${
                              currentSubStatus === 'ACTIVE'
                                ? 'bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800' 
                                : 'bg-gray-50 dark:bg-neutral-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-neutral-700'
                            }`}
                          >
                            <option value="FREE">체험판 (1명)</option>
                            <option value="COMPANY_5">기업 5인 플랜</option>
                            <option value="COMPANY_10">기업 10인 플랜</option>
                            <option value="COMPANY_15">기업 15인 플랜</option>
                            <option value="COMPANY_UNLIMITED">기업 무제한 플랜</option>
                          </select>
                          <div className="text-xs text-gray-500 dark:text-gray-400 mt-1 ml-1">
                            최대 {company.maxStaff === 9999 ? '무제한' : `${currentPlanType === 'FREE' ? 1 : (company.maxStaff || 1)}명`} (현재 {companyUsers.length}명)
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                          <div className="flex justify-end space-x-2">
                            <button
                              onClick={async (e) => {
                                e.stopPropagation();
                                const isBlocked = company.is_blocked;
                                const action = isBlocked ? '정지 해제' : '정지';
                                if (confirm(`이 회사와 소속된 모든 직원을 ${isBlocked ? '정지 해제' : '정지'} 하시겠습니까?`)) {
                                  try {
                                    const batch = writeBatch(db);
                                    batch.update(doc(db, 'Companies', company.id), { is_blocked: !isBlocked });
                                    for (const user of companyUsers) {
                                      batch.update(doc(db, 'Users', user.id), { is_blocked: !isBlocked });
                                    }
                                    await batch.commit();
                                    if (appUser) await logAdminAction(appUser.uid, appUser.email || '', !isBlocked ? 'BAN_COMPANY' : 'UNBAN_COMPANY', company.id, `${company.company_name} 기업을 ${!isBlocked ? '정지' : '정지 해제'} 처리함`);
                                    toast.success(`기업이 성공적으로 ${!isBlocked ? '정지' : '정지 해제'} 되었습니다.`);
                                  } catch (error) {
                                    console.error('Batch update failed', error);
                                    toast.error('오류가 발생했습니다.');
                                  }
                                }
                              }}
                              className={`${company.is_blocked ? 'text-green-600 bg-green-50 dark:bg-green-900/40 dark:text-green-400' : 'text-red-600 bg-red-50 dark:bg-red-900/40 dark:text-red-400'} hover:opacity-80 px-3 py-1.5 rounded-lg flex items-center gap-1`}
                              title={company.is_blocked ? "회사 정지 해제" : "회사 전체 정지"}
                            >
                              <Ban className="w-4 h-4" />
                              {company.is_blocked ? '정지 해제' : '전체 정지'}
                            </button>
                            <button
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (confirm(`이 기업(${company.company_name || company.id})을 '폐업 처리'하시겠습니까?\n\n이 기업은 '폐업 기업 관리' 메뉴로 이동되며, 소속된 모든 직원은 '개인 회원'으로 방출됩니다. (30일 뒤 자동 영구 삭제)`)) {
                                  try {
                                    const batch = writeBatch(db);
                                    // 1. 소속 직원 모두 방출
                                    for (const user of companyUsers) {
                                      batch.update(doc(db, 'Users', user.id), {
                                        company_code: null,
                                        company_name: null,
                                        role: "personal",
                                        planType: "PERSONAL",
                                        permission_level: 0,
                                        rank: "사원"
                                      });
                                    }
                                    // 2. 기업 상태를 DELETED로 변경
                                    batch.update(doc(db, 'Companies', company.id), {
                                      status: "DELETED",
                                      deleted_at: serverTimestamp()
                                    });
                                    await batch.commit();
                                    if (appUser) await logAdminAction(appUser.uid, appUser.email || '', 'SOFT_DELETE_COMPANY', company.id, `${company.company_name} 기업 폐업 처리 (휴지통 이동) 및 직원 방출`);
                                    toast.success('기업이 폐업 처리되어 폐업 보관함으로 이동되었습니다.');
                                  } catch (error) {
                                    console.error('Soft delete company failed', error);
                                    toast.error('폐업 처리 중 오류가 발생했습니다.');
                                  }
                                }
                              }}
                              className="text-orange-600 bg-orange-50 dark:bg-orange-900/40 dark:text-orange-400 hover:opacity-80 px-3 py-1.5 rounded-lg flex items-center gap-1"
                              title="폐업 처리 (휴지통으로 이동)"
                            >
                              <Archive className="w-4 h-4" />
                              폐업
                            </button>
                            <button
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (confirm(`정말로 이 기업(${company.company_name || company.id})을 완전히 삭제하시겠습니까?\n\n소속된 모든 직원은 '개인 회원'으로 방출되며, 이 작업은 되돌릴 수 없습니다.`)) {
                                  try {
                                    const batch = writeBatch(db);
                                    // 1. 소속 직원 모두 방출
                                    for (const user of companyUsers) {
                                      batch.update(doc(db, 'Users', user.id), {
                                        company_code: null,
                                        company_name: null,
                                        role: "user",
                                        planType: "PERSONAL",
                                        permission_level: 0,
                                        rank: "사원"
                                      });
                                    }
                                    // 2. 기업 문서 삭제
                                    batch.delete(doc(db, 'Companies', company.id));
                                    await batch.commit();
                                    if (appUser) await logAdminAction(appUser.uid, appUser.email || '', 'DELETE_COMPANY', company.id, `${company.company_name} 기업 영구 삭제 및 직원 방출 처리`);
                                    toast.success('기업이 성공적으로 삭제되었으며, 소속 직원들은 개인 회원으로 전환되었습니다.');
                                  } catch (error) {
                                    console.error('Delete company failed', error);
                                    toast.error('기업 삭제 중 오류가 발생했습니다.');
                                  }
                                }
                              }}
                              className="text-red-600 bg-red-50 dark:bg-red-900/40 dark:text-red-400 hover:opacity-80 px-3 py-1.5 rounded-lg flex items-center gap-1"
                              title="기업 영구 삭제"
                            >
                              <Trash2 className="w-4 h-4" />
                              삭제
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr>
                          <td colSpan={5} className="bg-gray-50/50 p-4 border-b border-gray-200">
                            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm ml-6">
                              <h4 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2">
                                <Users className="w-4 h-4 text-indigo-500" />
                                소속 직원 목록 ({companyUsers.length}명)
                              </h4>
                              {companyUsers.length > 0 ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                    {companyUsers.map(user => (
                                      <div key={user.id} className="p-3 bg-gray-50 rounded-lg border border-gray-100 flex flex-col relative pr-10">
                                        <span className="font-medium text-gray-900 text-sm flex items-center gap-2">
                                          {user.user_name || '이름 없음'} 
                                          <span className="text-[10px] text-gray-500 bg-gray-200 px-1.5 py-0.5 rounded font-bold">
                                            {user.rank || (user.role === 'master' ? '대표' : '사원')}
                                          </span>
                                          {user.is_blocked && (
                                            <span className="text-[10px] text-red-600 bg-red-100 px-1.5 py-0.5 rounded font-bold">
                                              정지됨
                                            </span>
                                          )}
                                        </span>
                                        <span className="text-xs text-gray-500 mt-1">{user.email || '이메일 없음'}</span>
                                        
                                        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex gap-1">
                                          <button 
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              const isBlocked = user.is_blocked;
                                              const action = isBlocked ? '정지 해제' : '정지';
                                              if(confirm(`이 계정을 ${action} 하시겠습니까?`)) {
                                                handleUpdateUser(user.id, { is_blocked: !isBlocked });
                                              }
                                            }}
                                            className={`${user.is_blocked ? 'text-green-600 bg-green-50 dark:bg-green-900/40 dark:text-green-400' : 'text-red-600 bg-red-50 dark:bg-red-900/40 dark:text-red-400'} hover:opacity-80 p-2 rounded-lg`}
                                            title={user.is_blocked ? "계정 정지 해제" : "계정 정지"}
                                          >
                                            <Ban className="w-4 h-4" />
                                          </button>
                                          <button 
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              if(confirm(`[${user.user_name || '이름 없음'}] 님을 이 기업에서 방출하여 개인회원으로 강등하시겠습니까?`)) {
                                                handleUpdateUser(user.id, {
                                                  company_code: null,
                                                  company_name: null,
                                                  role: "user",
                                                  planType: "PERSONAL",
                                                  permission_level: 0,
                                                  rank: "사원"
                                                });
                                              }
                                            }}
                                            className="text-orange-600 bg-orange-50 hover:opacity-80 p-2 rounded-lg"
                                            title="기업에서 방출 (개인회원 전환)"
                                          >
                                            <UserMinus className="w-4 h-4" />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                </div>
                              ) : (
                                <p className="text-sm text-gray-500">등록된 직원이 없습니다.</p>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
