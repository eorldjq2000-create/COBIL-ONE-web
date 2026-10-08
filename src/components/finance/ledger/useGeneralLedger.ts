import { useState, useEffect, useMemo, useCallback } from 'react';
import { db } from '@/lib/firebase';
import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  DocumentSnapshot,
  QueryConstraint
} from 'firebase/firestore';
import { getScopedDocs, getClientBranchScope } from '@/lib/branch/clientScope';
import { toKstDateString, kstDateStringAfterDays } from '@/lib/kst';
import { AccountItem, DEFAULT_KOREAN_ACCOUNTS, LedgerCalculationResult } from './types';

function buildLedgerQuery(company_code: string, start: string, end: string, afterDoc?: DocumentSnapshot | null) {
  const constraints: QueryConstraint[] = [];
  if (start) constraints.push(where('date', '>=', start));
  if (end) constraints.push(where('date', '<=', end));
  constraints.push(orderBy('date', 'asc'));
  if (afterDoc) constraints.push(startAfter(afterDoc));
  constraints.push(limit(100));
  return query(collection(db, 'Companies', company_code, 'JournalEntries'), ...constraints);
}

export function useGeneralLedger(
  company_code?: string,
  startDate: string = '',
  endDate: string = '',
  isRecentWeek: boolean = false,
  selectedAccountCode: string = ''
) {
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [lastDoc, setLastDoc] = useState<DocumentSnapshot | null>(null);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [allEntries, setAllEntries] = useState<any[]>([]);
  const today = toKstDateString();

  const filterStart = isRecentWeek ? kstDateStringAfterDays(-7) : startDate;
  const filterEnd = isRecentWeek ? today : endDate;

  useEffect(() => {
    if (!company_code) return;
    let isMounted = true;

    const loadInitialData = async () => {
      setIsLoading(true);
      try {
        const accPromise = accounts.length === 0
          ? getScopedDocs(collection(db, 'Companies', company_code, 'Accounts'))
          : Promise.resolve(null);

        const [accSnap, entSnap] = await Promise.all([
          accPromise,
          getScopedDocs(buildLedgerQuery(company_code, filterStart, filterEnd), { orderBy: 'date', direction: 'asc', limit: 100 })
        ]);
        if (!isMounted) return;

        if (accSnap) {
          const loaded = (accSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as (AccountItem & { active?: boolean })[])
            .filter(i => i.active !== false);
          const accMap = new Map<string, AccountItem>();
          for (const item of loaded) {
            const existing = accMap.get(item.code);
            if (!existing || item.id === item.code) {
              accMap.set(item.code, item);
            }
          }
          const unique = Array.from(accMap.values());
          const finalAcc = unique.length > 0 ? unique : DEFAULT_KOREAN_ACCOUNTS;
          setAccounts(finalAcc.sort((a, b) => a.code.localeCompare(b.code)));
        }

        setAllEntries(entSnap.docs.map(d => ({ id: d.id, ...d.data() })));
        setLastDoc(entSnap.docs.length > 0 ? entSnap.docs[entSnap.docs.length - 1] : null);
        setHasMore(entSnap.docs.length === 100);
      } catch (error) {
        console.error('Error fetching general ledger data:', error);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadInitialData();
    return () => { isMounted = false; };
  }, [company_code, filterStart, filterEnd]);

  const loadMore = useCallback(async () => {
    if (!company_code || !lastDoc || !hasMore || isLoadingMore) return;
    const scope = getClientBranchScope();
    if (scope !== 'ALL' && scope.length > 28) {
      console.warn('다중 지점(28개 초과) 커서 쿼리는 지원되지 않아 첫 페이지만 유지합니다.');
      setHasMore(false);
      return;
    }
    setIsLoadingMore(true);
    try {
      const snap = await getScopedDocs(
        buildLedgerQuery(company_code, filterStart, filterEnd, lastDoc),
        { orderBy: 'date', direction: 'asc', limit: 100 }
      );
      const moreData = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAllEntries(prev => [...prev, ...moreData]);
      setLastDoc(snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null);
      setHasMore(snap.docs.length === 100);
    } catch (err) {
      console.error('Failed to load more ledger entries:', err);
    } finally {
      setIsLoadingMore(false);
    }
  }, [company_code, lastDoc, hasMore, isLoadingMore, filterStart, filterEnd]);

  const ledgerData: LedgerCalculationResult | null = useMemo(() => {
    if (!selectedAccountCode) return null;
    const accountInfo = accounts.find(a => a.code === selectedAccountCode);
    if (!accountInfo) return null;

    // 계정 성격: 코드 첫자리 1(자산)·5(비용)·6,7,8류는 차변 잔액, 2(부채)·3(자본)·4(수익)는 대변 잔액
    const codePrefix = accountInfo.code.charAt(0);
    const isDebit = ['1', '5', '6', '7', '8'].includes(codePrefix) || accountInfo.category === '자산' || accountInfo.category === '비용';

    const allLines: any[] = [];
    allEntries.forEach(entry => {
      const st = entry.status ? String(entry.status).toUpperCase() : 'POSTED';
      if (st !== 'POSTED' && st !== 'APPROVED') return;
      if (!entry.lines) return;

      entry.lines.filter((l: any) => l.account_code === selectedAccountCode).forEach((tLine: any) => {
        allLines.push({
          date: entry.date,
          created_at: new Date(entry.created_at || 0).getTime() || 0,
          description: entry.description,
          client_name: entry.client_name,
          debit: Number(tLine.debit) || 0,
          credit: Number(tLine.credit) || 0,
          entryId: entry.id
        });
      });
    });

    allLines.sort((a, b) => {
      const diff = new Date(a.date).getTime() - new Date(b.date).getTime();
      return diff !== 0 ? diff : a.created_at - b.created_at;
    });

    let carriedDebit = 0, carriedCredit = 0;
    const prevLines = filterStart ? allLines.filter(l => l.date < filterStart) : [];
    prevLines.forEach(l => { carriedDebit += l.debit; carriedCredit += l.credit; });
    const carriedForwardBalance = isDebit ? carriedDebit - carriedCredit : carriedCredit - carriedDebit;

    const currentLines = allLines.filter(l => (!filterStart || l.date >= filterStart) && (!filterEnd || l.date <= filterEnd));
    let runningBalance = carriedForwardBalance;
    const displayLines = currentLines.map(l => {
      runningBalance += isDebit ? (l.debit - l.credit) : (l.credit - l.debit);
      return { ...l, balance: runningBalance };
    });

    return {
      accountInfo,
      carriedForwardBalance,
      displayLines,
      periodDebit: currentLines.reduce((s, l) => s + l.debit, 0),
      periodCredit: currentLines.reduce((s, l) => s + l.credit, 0),
      finalBalance: runningBalance
    };
  }, [selectedAccountCode, allEntries, filterStart, filterEnd, accounts]);

  return { isLoading, isLoadingMore, hasMore, loadMore, accounts, ledgerData, today };
}
