"use client";
import React, { useState, useEffect } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { Plus, ArrowLeft, Lock } from "lucide-react";
import Link from "next/link";
import JournalEntryForm from "@/components/finance/JournalEntryForm";
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, getDocs } from 'firebase/firestore';

export default function JournalEntriesPage() {
  const { appUser } = useAuth();
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewFinance !== false;
  
  const [showForm, setShowForm] = useState(false);
  const [entries, setEntries] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (appUser?.company_code) {
      loadEntries();
    }
  }, [appUser]);

  const loadEntries = async () => {
    if (!appUser?.company_code) return;
    setIsLoading(true);
    try {
      const cc = appUser.company_code;
      const snap = await getDocs(collection(db, 'Companies', cc, 'JournalEntries'));
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      data.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
      setEntries(data);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          이 메뉴를 열람할 권한이 부여되지 않았습니다.<br/>
          최고관리자 또는 부서장에게 권한 설정을 요청하세요.
        </p>
      </div>
    );
  }

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex items-center gap-4 mb-6">
          <Link href="/finance" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
            <ArrowLeft className="w-6 h-6 text-gray-500" />
          </Link>
          <h1 className="text-3xl font-bold flex-1 text-gray-900 dark:text-white">일반전표 관리</h1>
          {!showForm && (
            <button
              onClick={() => setShowForm(true)}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              전표 등록
            </button>
          )}
        </div>

        {showForm ? (
          <div className="mb-8">
            <JournalEntryForm 
              onSuccess={() => {
                setShowForm(false);
                loadEntries();
              }}
              onCancel={() => setShowForm(false)}
            />
          </div>
        ) : (
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-neutral-800 dark:text-gray-300">
                  <tr>
                    <th className="px-6 py-4">일자</th>
                    <th className="px-6 py-4">적요 (거래내용)</th>
                    <th className="px-6 py-4 text-right">차변 합계</th>
                    <th className="px-6 py-4 text-right">대변 합계</th>
                    <th className="px-6 py-4 text-center">상태</th>
                    <th className="px-6 py-4 text-center">작성자</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
                  {isLoading ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-8 text-center text-gray-500">데이터를 불러오는 중입니다...</td>
                    </tr>
                  ) : entries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-8 text-center text-gray-500">등록된 전표가 없습니다. 첫 전표를 등록해보세요!</td>
                    </tr>
                  ) : entries.map(entry => (
                    <tr key={entry.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                      <td className="px-6 py-4 whitespace-nowrap">{entry.date}</td>
                      <td className="px-6 py-4 font-medium text-gray-900 dark:text-white">{entry.description}</td>
                      <td className="px-6 py-4 text-right text-indigo-600 dark:text-indigo-400">{(entry.total_amount || 0).toLocaleString()}</td>
                      <td className="px-6 py-4 text-right text-indigo-600 dark:text-indigo-400">{(entry.total_amount || 0).toLocaleString()}</td>
                      <td className="px-6 py-4 text-center">
                        <span className="px-2.5 py-1 bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 text-xs font-medium rounded-full">
                          {entry.status === 'POSTED' ? '확정' : entry.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center text-gray-500">
                        {entry.creator_name || '시스템'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
