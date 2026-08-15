import { useState, useEffect, useMemo } from 'react';
import { db } from '@/lib/firebase';
import { collection, getDocs } from 'firebase/firestore';
import { AccountItem, DEFAULT_KOREAN_ACCOUNTS, LedgerCalculationResult } from './types';

export function useGeneralLedger(
  company_code?: string,
  startDate: string = '',
  endDate: string = '',
  isRecentWeek: boolean = false,
  selectedAccountCode: string = ''
) {
  const [isLoading, setIsLoading] = useState(true);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [allEntries, setAllEntries] = useState<any[]>([]);
  const today = new Date().toISOString().split('T')[0];

  useEffect(() => {
    if (!company_code) return;
    let isMounted = true;

    const loadInitialData = async () => {
      setIsLoading(true);
      try {
        const [accSnap, entSnap] = await Promise.all([
          getDocs(collection(db, 'Companies', company_code, 'Accounts')),
          getDocs(collection(db, 'Companies', company_code, 'JournalEntries'))
        ]);

        if (!isMounted) return;

        const loadedAccounts = accSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as AccountItem[];
        const uniqueAccounts = Array.from(new Map(loadedAccounts.map(item => [item.code, item])).values());
        const finalAccounts = uniqueAccounts.length > 0 ? uniqueAccounts : DEFAULT_KOREAN_ACCOUNTS;
        setAccounts(finalAccounts.sort((a, b) => a.code.localeCompare(b.code)));

        const data = entSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setAllEntries(data);
      } catch (error) {
        console.error(error);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadInitialData();
    return () => { isMounted = false; };
  }, [company_code]);

  const ledgerData: LedgerCalculationResult | null = useMemo(() => {
    if (!selectedAccountCode) return null;

    const accountInfo = accounts.find(a => a.code === selectedAccountCode);
    if (!accountInfo) return null;

    const isAssetOrExpense = accountInfo.code.startsWith('1') || accountInfo.code.startsWith('2') || accountInfo.code.startsWith('5') || accountInfo.code.startsWith('8');

    let filterStart = startDate;
    let filterEnd = endDate;
    if (isRecentWeek) {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      filterStart = weekAgo.toISOString().split('T')[0];
      filterEnd = today;
    }

    const allLines: any[] = [];
    allEntries.forEach(entry => {
      if (!entry.lines) return;
      const targetLines = entry.lines.filter((l: any) => l.account_code === selectedAccountCode);
      targetLines.forEach((tLine: any) => {
        allLines.push({
          date: entry.date,
          created_at: new Date(entry.created_at || 0).getTime() || 0,
          description: entry.description,
          client_name: entry.client_name,
          debit: tLine.debit || 0,
          credit: tLine.credit || 0,
          entryId: entry.id
        });
      });
    });

    allLines.sort((a, b) => {
      const dateA = new Date(a.date).getTime();
      const dateB = new Date(b.date).getTime();
      if (dateA !== dateB) return dateA - dateB;
      return a.created_at - b.created_at;
    });

    let carriedForwardBalance = 0;
    let carriedForwardDebit = 0;
    let carriedForwardCredit = 0;

    const previousLines = filterStart ? allLines.filter(l => l.date < filterStart) : [];
    previousLines.forEach(l => {
      carriedForwardDebit += l.debit;
      carriedForwardCredit += l.credit;
    });

    if (isAssetOrExpense) {
      carriedForwardBalance = carriedForwardDebit - carriedForwardCredit;
    } else {
      carriedForwardBalance = carriedForwardCredit - carriedForwardDebit;
    }

    const currentLines = allLines.filter(l => {
      if (filterStart && l.date < filterStart) return false;
      if (filterEnd && l.date > filterEnd) return false;
      return true;
    });

    let runningBalance = carriedForwardBalance;
    const displayLines = currentLines.map(l => {
      if (isAssetOrExpense) {
        runningBalance += (l.debit - l.credit);
      } else {
        runningBalance += (l.credit - l.debit);
      }
      return { ...l, balance: runningBalance };
    });

    const periodDebit = currentLines.reduce((sum, l) => sum + l.debit, 0);
    const periodCredit = currentLines.reduce((sum, l) => sum + l.credit, 0);

    return {
      accountInfo,
      carriedForwardBalance,
      displayLines,
      periodDebit,
      periodCredit,
      finalBalance: runningBalance
    };
  }, [selectedAccountCode, allEntries, startDate, endDate, isRecentWeek, accounts, today]);

  return {
    isLoading,
    accounts,
    ledgerData,
    today
  };
}
