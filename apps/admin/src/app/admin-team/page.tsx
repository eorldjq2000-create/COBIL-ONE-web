'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { Shield, ShieldAlert, ShieldOff, Search, UserPlus, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { logAdminAction } from '@/lib/auditLogger';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { formatKstDate } from '@/lib/kst';

export interface AdminMember {
  id: string;
  email?: string;
  user_name?: string;
  role?: string;
  joined_at?: { seconds: number; nanoseconds?: number };
  created_at?: { seconds: number; nanoseconds?: number };
  last_login?: { seconds: number; nanoseconds?: number };
}

export default function AdminTeamPage() {
  const { appUser, currentUser } = useAuth();
  const router = useRouter();
  const [admins, setAdmins] = useState<AdminMember[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // 1. 보안 체크: 최고 관리자(eorldjq2000@gmail.com)가 아니면 접근 차단
  useEffect(() => {
    if (appUser && appUser.email !== 'eorldjq2000@gmail.com') {
      toast.error('권한이 없습니다.');
      router.push('/');
    }
  }, [appUser, router]);

  // 2. 데이터 가져오기: role이 'admin'인 유저들만
  useEffect(() => {
    if (!appUser || appUser.email !== 'eorldjq2000@gmail.com') return;

    setIsLoading(true);
    const q = query(collection(db, 'Users'), where('role', '==', 'admin'));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedAdmins: AdminMember[] = [];
      snapshot.forEach((docSnap) => {
        fetchedAdmins.push({ id: docSnap.id, ...docSnap.data() } as AdminMember);
      });
      // Sort by joined date descending
      fetchedAdmins.sort((a, b) => {
        const aTime = a.joined_at?.seconds || a.created_at?.seconds || 0;
        const bTime = b.joined_at?.seconds || b.created_at?.seconds || 0;
        return bTime - aTime;
      });
      setAdmins(fetchedAdmins);
      setIsLoading(false);
    }, (error) => {
      console.error('Failed to fetch admins', error);
      toast.error('팀원 목록을 불러오는데 실패했습니다.');
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [appUser]);

  const handleDemoteAdmin = async (user: AdminMember) => {
    if (user.email === 'eorldjq2000@gmail.com') {
      toast.error('최고 관리자는 강등할 수 없습니다.');
      return;
    }

    if (!confirm(`정말로 [${user.user_name || user.email}] 계정을 관리자 팀에서 제외(강등) 하시겠습니까?\n해당 계정은 일반 유저로 변경됩니다.`)) return;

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
          promote: false,
        }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || '권한 변경 실패');
      }

      await logAdminAction('DEMOTE_ADMIN', user.id, `${user.email} 계정을 관리자 팀원에서 제외함`);

      toast.success(`${user.user_name || user.email} 계정이 관리자 팀에서 제외되었습니다.`);
    } catch (error: any) {
      console.error('Failed to demote admin', error);
      toast.error(error.message || '권한 변경 중 오류가 발생했습니다.');
    }
  };

  const handleResetMfa = async (user: AdminMember) => {
    if (user.email === 'eorldjq2000@gmail.com') {
      toast.error('최고 관리자 본인의 2차인증은 초기화할 수 없습니다.');
      return;
    }

    if (!confirm(`정말로 [${user.user_name || user.email}] 계정의 2차인증을 초기화하시겠습니까?\n해당 관리자는 다음 로그인 시 2차인증을 다시 등록해야 합니다.`)) return;

    try {
      const token = await currentUser?.getIdToken();
      if (!token) {
        toast.error('인증 토큰을 찾을 수 없습니다.');
        return;
      }

      const response = await fetch('/api/admin/mfa/reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ targetUid: user.id }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || '2차인증 초기화 실패');
      }

      toast.success(`${user.user_name || user.email} 계정의 2차인증이 초기화되었습니다.`);
    } catch (error: any) {
      console.error('Failed to reset MFA', error);
      toast.error(error.message || '2차인증 초기화 중 오류가 발생했습니다.');
    }
  };

  const filteredAdmins = admins.filter(admin => 
    (admin.email && admin.email.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (admin.user_name && admin.user_name.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  // 접근 권한이 없으면 빈 화면 반환 (리다이렉션 중)
  if (!appUser || appUser.email !== 'eorldjq2000@gmail.com') return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Shield className="w-6 h-6 text-indigo-500" />
            관리팀 관리
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            시스템 운영에 참여하는 관리자(팀원)들의 권한을 부여하고 관리합니다.
          </p>
        </div>
        
        <Link 
          href="/users"
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition-colors shrink-0 shadow-sm shadow-indigo-600/20"
        >
          <UserPlus className="w-4 h-4" />
          새로운 팀원 추가하기 (유저 목록으로 이동)
        </Link>
      </div>

      <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input 
            type="text" 
            placeholder="이름 또는 이메일 검색..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg focus:ring-2 focus:ring-indigo-500/50 outline-none transition-all"
          />
        </div>
        <div className="text-sm font-medium text-neutral-500 bg-neutral-50 dark:bg-neutral-800/50 px-4 py-2 rounded-lg">
          총 관리자 팀원 수: <span className="font-bold text-indigo-600 dark:text-indigo-400">{admins.length}명</span>
        </div>
      </div>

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
              ) : filteredAdmins.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                    조회된 관리자 팀원이 없습니다.
                  </td>
                </tr>
              ) : (
                filteredAdmins.map((admin) => (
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
                            onClick={() => handleResetMfa(admin)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:hover:bg-amber-900/40 dark:text-amber-400 rounded-lg text-xs font-bold transition-colors"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            2차인증 초기화
                          </button>
                          <button
                            onClick={() => handleDemoteAdmin(admin)}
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
    </div>
  );
}
