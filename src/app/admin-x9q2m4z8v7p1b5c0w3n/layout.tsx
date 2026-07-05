'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { Shield, Users, CreditCard, LayoutDashboard, LogOut, Building2, Megaphone, HeadphonesIcon, Settings, MessageSquare, ShieldAlert, Trash2, Moon, Sun, Menu, X } from 'lucide-react';
import { useTheme } from 'next-themes';
import { auth, db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { theme, setTheme } = useTheme();
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setIsAdmin(false);
        setIsLoading(false);
        router.push('/');
        return;
      }

      try {
        const adminDoc = await getDoc(doc(db, 'Admins', user.uid));
        if (adminDoc.exists()) {
          setIsAdmin(true);
        } else {
          setIsAdmin(false);
          router.push('/'); // 권한 없으면 메인으로
        }
      } catch (error) {
        console.error('Failed to check admin role:', error);
        setIsAdmin(false);
        router.push('/');
      } finally {
        setIsLoading(false);
      }
    });

    return () => unsubscribe();
  }, [router]);

  if (isLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-gray-50 dark:bg-neutral-900">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 dark:border-indigo-400"></div>
      </div>
    );
  }

  if (!isAdmin) {
    return null; // Redirection happens in useEffect
  }

  const navigation = [
    { name: '대시보드', href: '/admin-x9q2m4z8v7p1b5c0w3n', icon: LayoutDashboard },
    { name: '관리자 사내톡', href: '/admin-x9q2m4z8v7p1b5c0w3n/chat', icon: MessageSquare },
    { name: '회원 관리 (개인)', href: '/admin-x9q2m4z8v7p1b5c0w3n/users', icon: Users },
    { name: '기업 관리', href: '/admin-x9q2m4z8v7p1b5c0w3n/companies', icon: Building2 },
    { name: '폐업 기업 관리', href: '/admin-x9q2m4z8v7p1b5c0w3n/deleted-companies', icon: Trash2 },
    { name: '결제 내역 관리', href: '/admin-x9q2m4z8v7p1b5c0w3n/payments', icon: CreditCard },
    { name: '공지사항 관리', href: '/admin-x9q2m4z8v7p1b5c0w3n/system-notices', icon: Megaphone },
    { name: '고객 문의 관리', href: '/admin-x9q2m4z8v7p1b5c0w3n/support', icon: HeadphonesIcon },
    { name: '보안 감사 로그', href: '/admin-x9q2m4z8v7p1b5c0w3n/audit-logs', icon: ShieldAlert },
    { name: '시스템 설정', href: '/admin-x9q2m4z8v7p1b5c0w3n/settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-neutral-950 flex flex-col md:flex-row">
      {/* Mobile Header */}
      <div className="md:hidden flex items-center justify-between bg-white dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-800 p-4 sticky top-0 z-50">
        <div className="flex items-center">
          <Shield className="w-6 h-6 text-indigo-600 dark:text-indigo-400 mr-2" />
          <span className="font-bold text-lg text-gray-800 dark:text-white">Admin Panel</span>
        </div>
        <button onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg">
          {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Sidebar (Desktop & Mobile) */}
      <div className={`fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-neutral-900 border-r border-gray-200 dark:border-neutral-800 flex flex-col transition-transform duration-300 ease-in-out md:static md:translate-x-0 ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="h-16 flex items-center px-6 border-b border-gray-200 dark:border-neutral-800 hidden md:flex">
          <Shield className="w-6 h-6 text-indigo-600 dark:text-indigo-400 mr-2" />
          <span className="font-bold text-xl text-gray-800 dark:text-white">Admin Panel</span>
        </div>
        <nav className="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
          {navigation.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center px-4 py-3 text-sm font-medium rounded-lg transition-colors ${
                  isActive
                    ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400'
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-neutral-800 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                <item.icon className={`mr-3 h-5 w-5 ${isActive ? 'text-indigo-700 dark:text-indigo-400' : 'text-gray-400 dark:text-gray-500'}`} />
                {item.name}
              </Link>
            );
          })}
        </nav>
        <div className="p-4 border-t border-gray-200 dark:border-neutral-800 space-y-2">
          <button
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className="flex items-center w-full px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-800 hover:text-gray-900 dark:hover:text-white transition-colors"
          >
            {theme === 'dark' ? (
              <Sun className="mr-3 h-5 w-5 text-gray-400 dark:text-gray-500" />
            ) : (
              <Moon className="mr-3 h-5 w-5 text-gray-400 dark:text-gray-500" />
            )}
            {theme === 'dark' ? '라이트 모드' : '다크 모드'}
          </button>
          <button
            onClick={() => {
              auth.signOut();
              router.push('/');
            }}
            className="flex items-center w-full px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-800 hover:text-gray-900 dark:hover:text-white transition-colors"
          >
            <LogOut className="mr-3 h-5 w-5 text-gray-400 dark:text-gray-500" />
            로그아웃
          </button>
        </div>
      </div>

      {/* Mobile Overlay */}
      {isMobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-50 z-30 md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
