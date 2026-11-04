'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { Shield, Search, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AdminMember, demoteAdminMember, resetAdminMfa } from './adminTeamActions';
import { AdminTeamTable } from './AdminTeamTable';

export type { AdminMember };

export default function AdminTeamPage() {
  const { appUser, currentUser } = useAuth();
  const router = useRouter();
  const [admins, setAdmins] = useState<AdminMember[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (appUser && appUser.email !== 'eorldjq2000@gmail.com') {
      toast.error('권한이 없습니다.');
      router.push('/');
    }
  }, [appUser, router]);

  useEffect(() => {
    if (!appUser || appUser.email !== 'eorldjq2000@gmail.com') return;

    setIsLoading(true);
    const q = query(collection(db, 'Users'), where('role', '==', 'admin'));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedAdmins: AdminMember[] = [];
      snapshot.forEach((docSnap) => {
        fetchedAdmins.push({ id: docSnap.id, ...docSnap.data() } as AdminMember);
      });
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
    await demoteAdminMember(user, currentUser);
  };

  const handleResetMfa = async (user: AdminMember) => {
    await resetAdminMfa(user, currentUser);
  };

  const filteredAdmins = admins.filter(admin => 
    (admin.email && admin.email.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (admin.user_name && admin.user_name.toLowerCase().includes(searchTerm.toLowerCase()))
  );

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

      <AdminTeamTable
        admins={filteredAdmins}
        isLoading={isLoading}
        onResetMfa={handleResetMfa}
        onDemoteAdmin={handleDemoteAdmin}
      />
    </div>
  );
}
