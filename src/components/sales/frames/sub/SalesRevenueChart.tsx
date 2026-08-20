"use client";

import React, { useMemo } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { useLanguage } from "@/contexts/LanguageContext";

interface SalesRevenueChartProps {
  salesOrders: any[];
}

export default function SalesRevenueChart({ salesOrders }: SalesRevenueChartProps) {
    const { t, formatCurrency } = useLanguage();
  const chartData = useMemo(() => {
    // 1. Calculate dates (last 7 days)
    interface RevenueDayItem {
      name: string;
      revenue: number;
      newClients: number;
    }
    const data: RevenueDayItem[] = [];
    const now = new Date();
    
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = `${d.getMonth() + 1}/${d.getDate()}`;
      
      data.push({
        name: dateStr,
        revenue: 0,
        newClients: 0
      });
    }

    // 2. Aggregate data
    const clientFirstOrderMap = new Map<string, number>();

    salesOrders.forEach(order => {
      if (order.type !== 'SALE' || order.status === 'CANCELED') return;
      
      const orderTime = order.created_at?.toMillis?.() || 0;
      if (!orderTime) return;

      // Track first order time per client
      if (order.client) {
        if (!clientFirstOrderMap.has(order.client) || (clientFirstOrderMap.get(order.client) ?? Infinity) > orderTime) {
          clientFirstOrderMap.set(order.client, orderTime);
        }
      }

      const orderDate = new Date(orderTime);
      const dateStr = `${orderDate.getMonth() + 1}/${orderDate.getDate()}`;
      
      const targetDay = data.find(d => d.name === dateStr);
      if (targetDay) {
        targetDay.revenue += Number(order.amount || 0);
      }
    });

    // Count new clients per day
    clientFirstOrderMap.forEach((firstOrderTime, client) => {
       const orderDate = new Date(firstOrderTime);
       const dateStr = `${orderDate.getMonth() + 1}/${orderDate.getDate()}`;
       const targetDay = data.find(d => d.name === dateStr);
       if (targetDay) {
          targetDay.newClients += 1;
       }
    });

    return data;
  }, [salesOrders]);

  const CustomTooltip = ({ active, payload, label }: any) => {
      const { t } = useLanguage();
    if (active && payload && payload.length) {
      return (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-3 rounded-xl shadow-lg">
          <p className="font-bold text-xs text-neutral-800 dark:text-neutral-200 mb-2">{label}</p>
          <div className="space-y-1">
            <p className="text-[11px] font-bold" style={{ color: payload[0].color }}>
              {t('매출액:')}{formatCurrency(payload[0].value)}</p>
            <p className="text-[11px] font-bold" style={{ color: payload[1].color }}>
              {t('신규고객 확보:')}{payload[1].value}{t('건')}</p>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="h-64 w-full text-xs">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" className="dark:opacity-20" />
          <XAxis 
            dataKey="name" 
            axisLine={false} 
            tickLine={false} 
            tick={{ fontSize: 10, fill: '#9ca3af' }}
            dy={10}
          />
          <YAxis 
            yAxisId="left"
            axisLine={false} 
            tickLine={false}
            tick={{ fontSize: 10, fill: '#9ca3af' }}
            tickFormatter={(value) => `${value.toLocaleString()}`}
            dx={-10}
            width={60}
          />
          <YAxis 
            yAxisId="right" 
            orientation="right" 
            axisLine={false} 
            tickLine={false}
            tick={{ fontSize: 10, fill: '#9ca3af' }}
            dx={10}
            width={30}
          />
          <Tooltip content={<CustomTooltip />} />
          <Legend wrapperStyle={{ fontSize: '10px', paddingTop: '10px' }} />
          <Line 
            yAxisId="left"
            type="monotone" 
            dataKey="revenue" 
            name={t('매출액')}
            stroke="#6366f1" 
            strokeWidth={3}
            dot={{ r: 4, strokeWidth: 2, fill: '#fff' }}
            activeDot={{ r: 6, strokeWidth: 0, fill: '#6366f1' }}
          />
          <Line 
            yAxisId="right"
            type="monotone" 
            dataKey="newClients" 
            name={t('신규 확보(건)')}
            stroke="#10b981" 
            strokeWidth={3}
            dot={{ r: 4, strokeWidth: 2, fill: '#fff' }}
            activeDot={{ r: 6, strokeWidth: 0, fill: '#10b981' }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
