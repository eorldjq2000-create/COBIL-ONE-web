import { useState, useEffect, useCallback } from 'react';
import { toKstDateString, kstDateStringAfterDays } from '@/lib/kst';
import { AccountItem, DEFAULT_KOREAN_ACCOUNTS, LedgerCalculationResult } from './types';
import { v2AuthFetch } from '@/lib/v2/authFetch';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_ACCOUNT_UUID = 'a0000000-0000-0000-0000-000000000001';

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
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<AccountItem[]>(DEFAULT_KOREAN_ACCOUNTS);
  const [ledgerData, setLedgerData] = useState<LedgerCalculationResult | null>(null);
  const today = toKstDateString();

  const filterStart = isRecentWeek ? kstDateStringAfterDays(-7) : (startDate || '2000-01-01');
  const filterEnd = isRecentWeek ? today : (endDate || today);

  // 계정 목록 초기화 (initial-data 우선, 실패 시 기본 계정과목표)
  useEffect(() => {
    if (!company_code) return;
    let isMounted = true;

    const loadAccounts = async () => {
      try {
        const res = await fetch('/api/finance/initial-data', {
          headers: { 'x-company-id': company_code },
        });
        if (res.ok && isMounted) {
          const data = await res.json();
          if (Array.isArray(data?.accounts) && data.accounts.length > 0) {
            const valid = data.accounts.filter((a: any) => a && a.active !== false);
            setAccounts(valid.sort((a: any, b: any) => (a.code || '').localeCompare(b.code || '')));
            return;
          }
        }
      } catch {
        // 네트워크 또는 응답 실패 시 fallback 유지
      }
      if (isMounted) {
        setAccounts(DEFAULT_KOREAN_ACCOUNTS);
      }
    };

    loadAccounts();
    return () => { isMounted = false; };
  }, [company_code]);

  // v2 총계정원장 데이터 로드
  useEffect(() => {
    if (!company_code) {
      setIsLoading(false);
      return;
    }
    let isMounted = true;

    const loadLedger = async () => {
      setIsLoading(true);
      try {
        const matched = accounts.find(a => a.code === selectedAccountCode || (a as any).id === selectedAccountCode);
        const rawId = (matched as any)?.id || selectedAccountCode;
        const accountId = UUID_REGEX.test(rawId) ? rawId : DEFAULT_ACCOUNT_UUID;

        const params = new URLSearchParams({
          account_id: accountId,
          from: filterStart,
          to: filterEnd,
        });

        const res = await v2AuthFetch(`/api/v2/ledger/general-ledger?${params.toString()}`, {
          headers: {
            'x-company-id': company_code,
            'Content-Type': 'application/json',
          },
        });

        if (!isMounted) return;

        if (res.ok) {
          const data = await res.json();
          const rows = Array.isArray(data.rows) ? data.rows : [];
          const displayLines = rows.map((r: any) => ({
            date: r.posting_date,
            created_at: new Date(r.posting_date).getTime() || 0,
            description: r.description || '',
            client_name: r.client_name,
            debit: Number(r.debit) || 0,
            credit: Number(r.credit) || 0,
            balance: Number(r.running_balance) || 0,
            entryId: r.journal_entry_id,
          }));

          const accountInfo: AccountItem = matched || {
            id: accountId,
            code: data.code || selectedAccountCode,
            name: data.name || selectedAccountCode,
            category: data.normal_side === 'CREDIT' ? '부채' : '자산',
          };

          setLedgerData({
            accountInfo,
            carriedForwardBalance: Number(data.opening_balance) || 0,
            displayLines,
            periodDebit: displayLines.reduce((s: number, l: any) => s + l.debit, 0),
            periodCredit: displayLines.reduce((s: number, l: any) => s + l.credit, 0),
            finalBalance: Number(data.closing_balance) || 0,
          });
          setNextCursor(data.next_cursor || null);
          setHasMore(Boolean(data.next_cursor));
        } else {
          setLedgerData(null);
          setHasMore(false);
        }
      } catch (err) {
        console.error('Failed to load v2 general ledger:', err);
        if (isMounted) setLedgerData(null);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadLedger();
    return () => { isMounted = false; };
  }, [company_code, selectedAccountCode, filterStart, filterEnd, accounts]);

  const loadMore = useCallback(async () => {
    if (!company_code || !nextCursor || !hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const matched = accounts.find(a => a.code === selectedAccountCode || (a as any).id === selectedAccountCode);
      const rawId = (matched as any)?.id || selectedAccountCode;
      const accountId = UUID_REGEX.test(rawId) ? rawId : DEFAULT_ACCOUNT_UUID;

      const params = new URLSearchParams({
        account_id: accountId,
        from: filterStart,
        to: filterEnd,
        cursor: nextCursor,
      });

      const res = await v2AuthFetch(`/api/v2/ledger/general-ledger?${params.toString()}`, {
        headers: {
          'x-company-id': company_code,
          'Content-Type': 'application/json',
        },
      });

      if (res.ok) {
        const data = await res.json();
        const rows = Array.isArray(data.rows) ? data.rows : [];
        const newLines = rows.map((r: any) => ({
          date: r.posting_date,
          created_at: new Date(r.posting_date).getTime() || 0,
          description: r.description || '',
          client_name: r.client_name,
          debit: Number(r.debit) || 0,
          credit: Number(r.credit) || 0,
          balance: Number(r.running_balance) || 0,
          entryId: r.journal_entry_id,
        }));

        setLedgerData(prev => {
          if (!prev) return null;
          const merged = [...prev.displayLines, ...newLines];
          return {
            ...prev,
            displayLines: merged,
            periodDebit: merged.reduce((s, l) => s + l.debit, 0),
            periodCredit: merged.reduce((s, l) => s + l.credit, 0),
            finalBalance: Number(data.closing_balance) || prev.finalBalance,
          };
        });
        setNextCursor(data.next_cursor || null);
        setHasMore(Boolean(data.next_cursor));
      }
    } catch (err) {
      console.error('Failed to load more v2 general ledger lines:', err);
    } finally {
      setIsLoadingMore(false);
    }
  }, [company_code, selectedAccountCode, filterStart, filterEnd, nextCursor, hasMore, isLoadingMore, accounts]);

  return { isLoading, isLoadingMore, hasMore, loadMore, accounts, ledgerData, today };
}
