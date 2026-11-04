import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, getDocs, getDoc, doc, setDoc } from 'firebase/firestore';

export interface DashboardStats {
  todayUsers: number;
  todayPurchases: number;
  todayRevenue: number;
  totalUsers: number;
}

export type ChartViewType = 'week' | 'month' | 'year' | 'custom';

export function useDashboardData() {
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [stats, setStats] = useState<DashboardStats>({
    todayUsers: 0,
    todayPurchases: 0,
    todayRevenue: 0,
    totalUsers: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [chartView, setChartView] = useState<ChartViewType>('week');
  const [allPayments, setAllPayments] = useState<any[]>([]);
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    setIsLoading(true);
    try {
      // 1. 점검 모드 상태 가져오기
      const configDoc = await getDoc(doc(db, 'system_config', 'maintenance'));
      if (configDoc.exists()) {
        setIsMaintenance(configDoc.data()?.is_active || false);
      }

      // 2. 서버 API 엔드포인트에서 집계 데이터 수신
      const res = await fetch('/api/admin/dashboard-stats');
      if (res.ok) {
        const data = await res.json();
        if (data.stats) {
          setStats(data.stats);
        }
        if (data.chartPayments) {
          setAllPayments(data.chartPayments.map((p: any) => ({
            ...p,
            created_at: p.created_at ? { seconds: Math.floor(new Date(p.created_at).getTime() / 1000) } : null,
          })));
        }
      }
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const toggleMaintenance = async () => {
    if (!confirm(isMaintenance ? '점검 모드를 해제하시겠습니까?' : '정말 시스템 점검 모드를 켜시겠습니까? 모든 유저의 접근이 차단됩니다.')) return;
    
    try {
      await setDoc(doc(db, 'system_config', 'maintenance'), {
        is_active: !isMaintenance,
        updated_at: new Date()
      }, { merge: true });

      setIsMaintenance(!isMaintenance);
      alert('점검 모드 상태가 변경되었습니다.');
    } catch (error) {
      console.error('Failed to toggle maintenance mode', error);
      alert('오류가 발생했습니다.');
    }
  };

  const getChartData = () => {
    const now = new Date();
    const dataMap = new Map<string, number>();

    if (chartView === 'week') {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        dataMap.set(`${d.getMonth() + 1}/${d.getDate()}(${['일','월','화','수','목','금','토'][d.getDay()]})`, 0);
      }
    } else if (chartView === 'month') {
      for (let i = 29; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        dataMap.set(`${d.getMonth() + 1}/${d.getDate()}`, 0);
      }
    } else if (chartView === 'year') {
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        dataMap.set(`${d.getFullYear()}년 ${d.getMonth() + 1}월`, 0);
      }
    } else if (chartView === 'custom' && customStartDate && customEndDate) {
      const start = new Date(customStartDate);
      start.setHours(0,0,0,0);
      const end = new Date(customEndDate);
      end.setHours(23,59,59,999);
      
      const diffTime = end.getTime() - start.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      if (diffDays > 0 && diffDays <= 365) {
        for (let i = 0; i < diffDays; i++) {
          const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
          dataMap.set(`${d.getMonth() + 1}/${d.getDate()}`, 0);
        }
      }
    }

    allPayments.forEach(p => {
      if (p.status !== 'success') return;
      const pDate = p.created_at?.seconds ? new Date(p.created_at.seconds * 1000) : null;
      if (!pDate) return;

      let key = '';
      if (chartView === 'week') {
        key = `${pDate.getMonth() + 1}/${pDate.getDate()}(${['일','월','화','수','목','금','토'][pDate.getDay()]})`;
      } else if (chartView === 'month') {
        key = `${pDate.getMonth() + 1}/${pDate.getDate()}`;
      } else if (chartView === 'year') {
        key = `${pDate.getFullYear()}년 ${pDate.getMonth() + 1}월`;
      } else if (chartView === 'custom' && customStartDate && customEndDate) {
        const start = new Date(customStartDate);
        start.setHours(0,0,0,0);
        const end = new Date(customEndDate);
        end.setHours(23,59,59,999);
        
        if (pDate >= start && pDate <= end) {
          key = `${pDate.getMonth() + 1}/${pDate.getDate()}`;
        }
      }

      if (key && dataMap.has(key)) {
        dataMap.set(key, dataMap.get(key)! + (p.amount || 0));
      }
    });

    return Array.from(dataMap.entries()).map(([name, revenue]) => ({ name, revenue }));
  };

  return {
    isMaintenance,
    stats,
    isLoading,
    chartView,
    customStartDate,
    customEndDate,
    setChartView,
    setCustomStartDate,
    setCustomEndDate,
    toggleMaintenance,
    chartData: getChartData(),
  };
}
