"use client";

import { useState } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { useAuth } from "@/contexts/AuthContext";
import { getPlanLimits } from "@/lib/planLimits";
import { Lock } from "lucide-react";
import Link from "next/link";

export default function DashboardPieChart({ data, total }: { data: any, total: number }) {
  const [isHovering, setIsHovering] = useState(false);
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
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-base font-bold text-neutral-900 dark:text-white">전체 재고 상태 요약</h3>
        <span className="text-sm font-medium text-neutral-500 bg-neutral-100 dark:bg-neutral-800 px-3 py-1 rounded-full">
          총 {total}개
        </span>
      </div>
      <div className="h-[350px] w-full relative">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data.filter((entry: any) => entry.value > 0)}
              cx="50%"
              cy="50%"
              innerRadius={70}
              outerRadius={110}
              paddingAngle={5}
              dataKey="value"
              isAnimationActive={false}
              labelLine={{ stroke: '#9ca3af', strokeWidth: 1 }}
              label={({ x, y, cx, name, value }) => {
                return (
                  <text 
                    x={x} 
                    y={y} 
                    fill="#6b7280" 
                    textAnchor={x > cx ? 'start' : 'end'} 
                    dominantBaseline="central" 
                    fontSize={11} 
                    fontWeight={500}
                  >
                    {name} ({value}개)
                  </text>
                );
              }}
              onMouseEnter={() => setIsHovering(true)}
              onMouseLeave={() => setIsHovering(false)}
            >
              {data.filter((entry: any) => entry.value > 0).map((entry: any, index: number) => (
                <Cell key={`cell-${index}`} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip 
              position={{ x: 0, y: 0 }}
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  return (
                    <div style={{ borderRadius: '8px', border: '1px solid #e5e5e5', backgroundColor: '#fff', color: '#000', padding: '8px 12px', zIndex: 100, fontSize: '13px', boxShadow: '0 4px 6px rgba(0,0,0,0.1)' }}>
                      <span style={{ color: payload[0].payload.color, marginRight: '6px' }}>●</span>
                      <span>{payload[0].name} : {payload[0].value}개</span>
                    </div>
                  );
                }
                return null;
              }}
            />
            <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: '12px' }} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
