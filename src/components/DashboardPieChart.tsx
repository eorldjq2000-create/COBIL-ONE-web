"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';

interface ChartData {
  name: string;
  value: number;
  color: string;
}

interface Props {
  data: ChartData[];
  total: number;
}

const renderCustomizedLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, percent, name, value }: any) => {
  const RADIAN = Math.PI / 180;
  // Calculate position for outside label
  const radius = outerRadius * 1.25;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);

  if (percent === 0) return null;

  return (
    <text 
      x={x} 
      y={y} 
      fill="#888" 
      textAnchor={x > cx ? 'start' : 'end'} 
      dominantBaseline="central"
      className="text-[13px] font-bold dark:fill-neutral-400"
    >
      {`${name} ${value}개 (${(percent * 100).toFixed(0)}%)`}
    </text>
  );
};

export default function DashboardPieChart({ data, total }: Props) {
  // Filter out zero values so they don't render tiny slices or labels
  const activeData = data.filter(d => d.value > 0);

  return (
    <div className="w-full h-[350px] relative">
      {/* Center Text */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none mt-[-20px]">
        <span className="text-sm text-neutral-500 dark:text-neutral-400 font-medium mb-1">전체 물품</span>
        <span className="text-3xl font-black text-neutral-900 dark:text-white">{total}<span className="text-xl ml-1">개</span></span>
      </div>

      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={activeData}
            cx="50%"
            cy="50%"
            innerRadius={80}
            outerRadius={110}
            paddingAngle={3}
            startAngle={270}
            endAngle={-90}
            dataKey="value"
            isAnimationActive={false}
            labelLine={{ stroke: '#888', strokeWidth: 1, strokeDasharray: '3 3' }}
            label={renderCustomizedLabel}
          >
            {activeData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} stroke="transparent" />
            ))}
          </Pie>
          <Tooltip 
            formatter={(value: number) => [`${value}개`, '수량']}
            contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
          />
          <Legend verticalAlign="bottom" height={36} iconType="circle" />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
