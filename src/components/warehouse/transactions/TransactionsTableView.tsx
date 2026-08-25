'use client';

import React from 'react';
import { Transaction } from '@/hooks/useWarehouseTransactions';
import { TransactionsTableHeader } from './TransactionsTableHeader';
import { TransactionsEmptyState } from './TransactionsEmptyState';
import { TransactionRow } from '../TransactionRow';
import { TransactionMobileCard } from './TransactionMobileCard';

interface TransactionsTableViewProps {
  loading: boolean;
  isDataEmpty: boolean;
  selectedMonth: string;
  paginatedData: Transaction[];
  activeHighlightId: string | null;
  sortDirection: 'asc' | 'desc';
  onToggleSort: () => void;
  columnWidths?: Record<string, number>;
  onResizeColumn?: (id: string, newWidth: number) => void;
  onSelectDetail: (tx: Transaction) => void;
  formatDate: (val: any) => string;
  getWarehouseName: (tx: Transaction) => string;
  onSelectMobileCard: (tx: Transaction) => void;
}

export function TransactionsTableView({
  loading,
  isDataEmpty,
  selectedMonth,
  paginatedData,
  activeHighlightId,
  sortDirection,
  onToggleSort,
  columnWidths,
  onResizeColumn,
  onSelectDetail,
  formatDate,
  getWarehouseName,
  onSelectMobileCard,
}: TransactionsTableViewProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden flex flex-col">
      {/* PC Table View with Resizable Columns */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <TransactionsTableHeader
            sortDirection={sortDirection}
            onToggleSort={onToggleSort}
            columnWidths={columnWidths}
            onResizeColumn={onResizeColumn}
          />
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {isDataEmpty ? (
              <TransactionsEmptyState loading={loading} selectedMonth={selectedMonth} variant="table" />
            ) : (
              paginatedData.map((tx) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  activeHighlightId={activeHighlightId}
                  onSelect={onSelectDetail}
                  formatDate={formatDate}
                  getWarehouseName={getWarehouseName}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Card View */}
      <div className="block md:hidden p-4 space-y-3 bg-neutral-50/50 dark:bg-neutral-950/50 min-h-[400px]">
        {isDataEmpty ? (
          <TransactionsEmptyState loading={loading} selectedMonth={selectedMonth} variant="cards" />
        ) : (
          paginatedData.map((tx) => (
            <TransactionMobileCard
              key={tx.id}
              tx={tx}
              activeHighlightId={activeHighlightId}
              formatDate={formatDate}
              getWarehouseName={getWarehouseName}
              onSelect={onSelectMobileCard}
            />
          ))
        )}
      </div>
    </div>
  );
}
