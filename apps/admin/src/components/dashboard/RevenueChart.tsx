import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { ChartViewType } from '@/hooks/useDashboardData';

interface RevenueChartProps {
  chartData: { name: string; revenue: number }[];
  chartView: ChartViewType;
  customStartDate: string;
  customEndDate: string;
  setChartView: (view: ChartViewType) => void;
  setCustomStartDate: (date: string) => void;
  setCustomEndDate: (date: string) => void;
}

export function RevenueChart({
  chartData,
  chartView,
  customStartDate,
  customEndDate,
  setChartView,
  setCustomStartDate,
  setCustomEndDate,
}: RevenueChartProps) {
  return (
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
                className="border border-gray-300 rounded px-2 py-1.5 outline-none focus:ring-2 focus:ring-indigo-500 dark:bg-neutral-800 dark:border-neutral-700" 
              />
              <span className="text-gray-500 dark:text-gray-400">~</span>
              <input 
                type="date" 
                value={customEndDate} 
                onChange={e => setCustomEndDate(e.target.value)} 
                className="border border-gray-300 rounded px-2 py-1.5 outline-none focus:ring-2 focus:ring-indigo-500 dark:bg-neutral-800 dark:border-neutral-700" 
              />
            </div>
          )}
        </div>
      </div>
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
            <Line type="monotone" dataKey="revenue" name="매출(₩)" stroke="#4f46e5" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
            <CartesianGrid stroke="#f3f4f6" strokeDasharray="5 5" className="dark:stroke-neutral-800" />
            <XAxis dataKey="name" stroke="#9ca3af" tick={{ fontSize: 12 }} />
            <YAxis stroke="#9ca3af" tick={{ fontSize: 12 }} tickFormatter={(value) => `₩${value.toLocaleString()}`} width={80} />
            <Tooltip 
              formatter={(value: number) => [`₩${value.toLocaleString()}`, '매출']}
              contentStyle={{ backgroundColor: '#fff', borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
              wrapperClassName="dark:!bg-neutral-800 dark:!text-white"
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
