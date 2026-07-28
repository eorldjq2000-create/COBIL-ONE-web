import useSWR from 'swr';
import { db, auth } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';

const fetcher = async (key: string) => {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({
        finance: '₩1,245,000,000',
        sales: '24',
        warehouse: '12',
        production: '98%',
        scm: '4',
        hr: '3',
        approval: '7',
        collab: '2',
      });
    }, 500);
  });
};

export function useMobileDashboardStats(moduleId: string, inView: boolean = true) {
  // Only fetch if the component is in view (Lazy Fetching)
  const { data, error, isLoading } = useSWR(
    inView ? `dashboard-stats` : null,
    fetcher,
    { refreshInterval: 30000, dedupingInterval: 10000 } // Poll every 30 seconds
  );

  return {
    value: data ? (data as any)[moduleId] : '...',
    isLoading,
    isError: error
  };
}
