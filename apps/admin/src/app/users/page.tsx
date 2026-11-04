'use client';

import React from 'react';
import { Search, Download } from 'lucide-react';
import { exportToCsv } from '@/lib/exportCsv';
import { useAuth } from '@/contexts/AuthContext';
import SubscriptionAdjustModal from '@/components/SubscriptionAdjustModal';
import { useUsersAdmin } from '@/hooks/useUsersAdmin';
import { UsersTable } from './UsersTable';
import {
  handleAssignCompany,
  handleCreateCompanyForUser,
  handleToggleAdminRole,
  handleToggleBlock,
} from './userCompanyActions';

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
    isAdjustModalOpen,
    setIsAdjustModalOpen,
    adjustTarget,
    setAdjustTarget,
    handleSort,
    handleUpdateUser,
  } = useUsersAdmin();

  const handleOpenAdjustModal = (user: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setAdjustTarget(user);
    setIsAdjustModalOpen(true);
  };

  const handleExportCsv = () => {
    const headers = ['id', 'user_name', 'email', 'role', 'planType', 'subscription_status', 'company_name', 'joined_at', 'marketing_consent', 'marketing_consent_date'];
    exportToCsv('users_export.csv', filteredUsers, headers);
  };

  const getIdToken = async () => currentUser?.getIdToken();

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

      <UsersTable
        users={filteredUsers}
        isLoading={isLoading}
        currentUserId={appUser?.uid}
        onSort={handleSort}
        onOpenAdjustModal={handleOpenAdjustModal}
        onToggleAdminRole={(u) => handleToggleAdminRole(u, getIdToken)}
        onToggleBlock={(u) => handleToggleBlock(u, handleUpdateUser)}
        onAssignCompany={(u) => handleAssignCompany(u, handleUpdateUser)}
        onCreateCompany={(u) => handleCreateCompanyForUser(u, getIdToken)}
      />

      <SubscriptionAdjustModal
        isOpen={isAdjustModalOpen}
        onClose={() => setIsAdjustModalOpen(false)}
        targetData={adjustTarget}
        targetType="user"
      />
    </div>
  );
}
