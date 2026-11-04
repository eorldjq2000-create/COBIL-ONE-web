"use client"

import { ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts"

interface SalesChartProps {
  data: { name: string; total: number }[];
  type?: 'area' | 'bar';
}

export default function SalesChart({ data, type = 'area' }: SalesChartProps) {
  const formatYAxis = (value: number) => {
    if (value === 0) return '₩0';
    return `₩${(value / 10000).toLocaleString()}만`;
  };

  const ChartComponent = type === 'area' ? AreaChart : BarChart;

  return (
    <ResponsiveContainer width="100%" height="100%">
      <ChartComponent data={data} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
            <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#374151" opacity={0.2} />
        <XAxis 
          dataKey="name" 
          stroke="#6b7280" 
          fontSize={12} 
          tickLine={false} 
          axisLine={false} 
        />
        <YAxis 
          stroke="#6b7280" 
          fontSize={12} 
          tickLine={false} 
          axisLine={false} 
          tickFormatter={formatYAxis}
        />
        <Tooltip 
          formatter={(value: number) => [`₩${value.toLocaleString()}`, "매출"]}
          contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)' }}
          cursor={{ fill: 'rgba(16, 185, 129, 0.1)' }}
        />
        {type === 'area' ? (
          <Area 
            type="monotone" 
            dataKey="total" 
            stroke="#10b981" 
            strokeWidth={3}
            fillOpacity={1} 
            fill="url(#colorTotal)" 
          />
        ) : (
          <Bar 
            dataKey="total" 
            fill="#10b981" 
            radius={[4, 4, 0, 0]}
            maxBarSize={60}
          />
        )}
      </ChartComponent>
    </ResponsiveContainer>
  )
}
