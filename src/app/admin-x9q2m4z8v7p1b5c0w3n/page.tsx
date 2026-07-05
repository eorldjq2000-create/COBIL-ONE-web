'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, getDocs, getDoc, doc, setDoc } from 'firebase/firestore';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { AlertTriangle, Users, DollarSign, Activity } from 'lucide-react';

export default function AdminDashboard() {
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [stats, setStats] = useState({
    todayUsers: 0,
    todayPurchases: 0,
    todayRevenue: 0,
    totalUsers: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [chartView, setChartView] = useState<'week'|'month'|'year'|'custom'>('week');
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

      // 2. 유저 데이터 가져오기
      const usersSnapshot = await getDocs(collection(db, 'Users'));
      const users: any[] = [];
      usersSnapshot.forEach(d => users.push(d.data()));
      
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const newUsers = users.filter((u: any) => {
        const created = u.created_at?.seconds ? new Date(u.created_at.seconds * 1000) : new Date(0);
        return created >= today;
      });

      setStats(prev => ({ ...prev, totalUsers: users.length, todayUsers: newUsers.length }));

      // 3. 결제 데이터 가져오기
      const paySnapshot = await getDocs(collection(db, 'payments'));
      const payments: any[] = [];
      paySnapshot.forEach(d => payments.push(d.data()));
      setAllPayments(payments);

      const todayPays = payments.filter((p: any) => {
        const created = p.created_at?.seconds ? new Date(p.created_at.seconds * 1000) : new Date(0);
        return created >= today && p.status === 'success';
      });

      const revenue = todayPays.reduce((acc: number, curr: any) => acc + (curr.amount || 0), 0);

      setStats(prev => ({ 
        ...prev, 
        todayPurchases: todayPays.length,
        todayRevenue: revenue
      }));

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

  const chartData = getChartData();

  if (isLoading) return <div>Loading dashboard...</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Dashboard</h1>
        
        <button
          onClick={toggleMaintenance}
          className={`flex items-center px-4 py-2 rounded-lg font-medium text-white transition-colors ${
            isMaintenance ? 'bg-red-600 hover:bg-red-700' : 'bg-gray-400 hover:bg-gray-50 dark:hover:bg-neutral-800/500'
          }`}
        >
          <AlertTriangle className="w-5 h-5 mr-2" />
          {isMaintenance ? '긴급 점검 모드 활성화됨' : '긴급 점검 모드 켜기'}
        </button>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">오늘 가입자</p>
              <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">{stats.todayUsers}</p>
            </div>
            <div className="bg-blue-50 p-3 rounded-lg">
              <Users className="w-6 h-6 text-blue-600" />
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">오늘 결제 건수</p>
              <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">{stats.todayPurchases}</p>
            </div>
            <div className="bg-green-50 p-3 rounded-lg">
              <Activity className="w-6 h-6 text-green-600" />
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">오늘 총 매출</p>
              <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">₩{stats.todayRevenue.toLocaleString()}</p>
            </div>
            <div className="bg-indigo-50 p-3 rounded-lg">
              <DollarSign className="w-6 h-6 text-indigo-600" />
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">총 회원 수</p>
              <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">{stats.totalUsers}</p>
            </div>
            <div className="bg-purple-50 p-3 rounded-lg">
              <Users className="w-6 h-6 text-purple-600" />
            </div>
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mt-1">
            {chartView === 'week' ? '주간' : chartView === 'month' ? '월간' : chartView === 'year' ? '연간' : '지정 기간'} 매출 추이
          </h2>
          <div className="flex flex-col items-end gap-2 mt-2 sm:mt-0">
            <div className="flex bg-gray-100 dark:bg-neutral-800/50 p-1 rounded-lg">
              <button 
                onClick={() => setChartView('week')}
                className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${chartView === 'week' ? 'bg-white dark:bg-neutral-900 shadow-sm text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:text-gray-300'}`}
              >
                일주일
              </button>
              <button 
                onClick={() => setChartView('month')}
                className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${chartView === 'month' ? 'bg-white dark:bg-neutral-900 shadow-sm text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:text-gray-300'}`}
              >
                한 달
              </button>
              <button 
                onClick={() => setChartView('year')}
                className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${chartView === 'year' ? 'bg-white dark:bg-neutral-900 shadow-sm text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:text-gray-300'}`}
              >
                1년
              </button>
              <button 
                onClick={() => setChartView('custom')}
                className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${chartView === 'custom' ? 'bg-white dark:bg-neutral-900 shadow-sm text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:text-gray-300'}`}
              >
                기간 지정
              </button>
            </div>
            
            {chartView === 'custom' && (
              <div className="flex items-center gap-2 text-sm">
                <input 
                  type="date" 
                  value={customStartDate} 
                  onChange={e => setCustomStartDate(e.target.value)} 
                  className="border border-gray-300 rounded px-2 py-1.5 outline-none focus:ring-2 focus:ring-indigo-500" 
                />
                <span className="text-gray-500 dark:text-gray-400">~</span>
                <input 
                  type="date" 
                  value={customEndDate} 
                  onChange={e => setCustomEndDate(e.target.value)} 
                  className="border border-gray-300 rounded px-2 py-1.5 outline-none focus:ring-2 focus:ring-indigo-500" 
                />
              </div>
            )}
          </div>
        </div>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
              <Line type="monotone" dataKey="revenue" name="매출(₩)" stroke="#4f46e5" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
              <CartesianGrid stroke="#f3f4f6" strokeDasharray="5 5" />
              <XAxis dataKey="name" stroke="#9ca3af" tick={{ fontSize: 12 }} />
              <YAxis stroke="#9ca3af" tick={{ fontSize: 12 }} tickFormatter={(value) => `₩${value.toLocaleString()}`} width={80} />
              <Tooltip 
                formatter={(value: number) => [`₩${value.toLocaleString()}`, '매출']}
                contentStyle={{ backgroundColor: '#fff', borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
