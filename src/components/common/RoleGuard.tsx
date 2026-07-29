"use client";

import { useEffect, ReactNode, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/utils/permissions';
import { UserPermissions } from '@/contexts/AuthContext';

interface RoleGuardProps {
  children: ReactNode;
  requiredPermission: keyof UserPermissions;
}

export default function RoleGuard({ children, requiredPermission }: RoleGuardProps) {
  const { appUser, isLoading } = useAuth();
  const router = useRouter();
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);

  useEffect(() => {
    // 1. 인증 정보 로딩 중일 때는 평가 보류
    if (isLoading) return;

    // 2. 권한 평가
    const hasAccess = hasPermission(appUser, requiredPermission);
    
    if (!hasAccess) {
      toast.error("해당 페이지에 접근할 수 있는 권한이 없습니다.");
      router.replace('/dashboard');
    } else {
      setIsAuthorized(true);
    }
  }, [appUser, isLoading, requiredPermission, router]);

  // 로딩 중이거나 권한 체크가 완료되지 않은 경우 렌더링하지 않음 (Skeleton UI 반환)
  if (isLoading || isAuthorized === null) {
    return (
      <div className="w-full h-screen p-6 bg-white dark:bg-neutral-900 animate-pulse flex flex-col gap-6">
        <div className="h-10 w-1/4 bg-neutral-200 dark:bg-neutral-800 rounded-lg"></div>
        <div className="flex gap-6">
          <div className="flex-1 h-32 bg-neutral-100 dark:bg-neutral-800 rounded-xl"></div>
          <div className="flex-1 h-32 bg-neutral-100 dark:bg-neutral-800 rounded-xl"></div>
          <div className="flex-1 h-32 bg-neutral-100 dark:bg-neutral-800 rounded-xl"></div>
        </div>
        <div className="flex-1 bg-neutral-50 dark:bg-neutral-800/50 rounded-2xl"></div>
      </div>
    );
  }

  return <>{children}</>;
}
