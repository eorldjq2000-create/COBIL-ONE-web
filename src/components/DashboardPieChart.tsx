"use client";

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { useAuth } from "@/contexts/AuthContext";
import { getPlanLimits } from "@/lib/planLimits";
import { Lock } from "lucide-react";
import Link from "next/link";

export default function DashboardPieChart({ data, total }: { data: any, total: number }) {
  const { appUser } = useAuth();
  const planLimits = getPlanLimits(appUser?.planType);

  // 차트 시각화는 PRO 이상에서만 제공된다고 가정 (planLimits에 없으면 일단 PRO 이상으로 제한)
  const isProOrAbove = appUser?.planType === 'COMPANY_10' || appUser?.planType === 'COMPANY_15' || appUser?.planType === 'COMPANY_UNLIMITED' || appUser?.role === 'master';

  if (!isProOrAbove) {
    return (
      <div className="p-10 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-center flex flex-col items-center justify-center min-h-[300px]">
        <div className="w-16 h-16 bg-neutral-200 dark:bg-neutral-800 rounded-full mb-4 flex items-center justify-center">
          <Lock className="w-6 h-6 text-neutral-400" />
        </div>
        <p className="text-neutral-600 dark:text-neutral-400 font-medium mb-2">차트 시각화 기능은 프로 요금제 이상에서 제공됩니다.</p>
        <p className="text-sm text-neutral-400 mb-6">총 자재: {total}개</p>
        <Link 
          href="/billing"
          className="text-sm bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition-colors font-medium"
        >
          요금제 업그레이드
        </Link>
      </div>
    );
  }

  // 데이터가 없을 경우
  if (total === 0) {
    return (
      <div className="p-10 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-center flex flex-col items-center justify-center min-h-[300px]">
        <p className="text-neutral-500 font-medium">등록된 자재가 없습니다.</p>
      </div>
    );
  }

  return (
    <div className="p-6 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-neutral-900 w-full">
      <h3 className="text-base font-bold text-neutral-900 dark:text-white mb-6">전체 재고 상태 요약</h3>
      <div className="h-[300px] w-full relative">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={100}
              paddingAngle={5}
              dataKey="value"
              isAnimationActive={false} // 깜빡임 방지
            >
              {data.map((entry: any, index: number) => (
                <Cell key={`cell-${index}`} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip 
              formatter={(value: number) => [`${value}개`, '수량']}
              contentStyle={{ borderRadius: '8px', border: '1px solid #e5e5e5', backgroundColor: '#fff', color: '#000' }}
            />
            <Legend verticalAlign="bottom" height={36} />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-2xl font-black text-neutral-800 dark:text-white">{total}</span>
          <span className="text-xs text-neutral-500 font-medium">Total Items</span>
        </div>
      </div>
    </div>
  );
}
