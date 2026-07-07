"use client";

import { useState } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { useAuth } from "@/contexts/AuthContext";
import { getPlanLimits } from "@/lib/planLimits";
import { Lock } from "lucide-react";
import Link from "next/link";

export default function DashboardPieChart({ data, total }: { data: any, total: number }) {
  const [activeItem, setActiveItem] = useState<any>(null);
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
      <div className="flex flex-col md:flex-row items-center justify-center gap-8 md:gap-12 w-full h-auto md:h-[350px]">
        
        {/* Left: Info Box (Tooltip replacement) */}
        <div className="w-48 h-[120px] shrink-0 relative flex items-center">
          {activeItem ? (
            <div className="w-full relative bg-neutral-900 border border-blue-500 rounded-lg p-4 shadow-2xl animate-in fade-in duration-200">
              {/* Right pointing arrow (hidden on mobile) */}
              <div className="hidden md:block absolute top-1/2 -right-[9px] -translate-y-1/2 w-0 h-0 border-y-[8px] border-y-transparent border-l-[8px] border-l-blue-500">
                <div className="absolute top-1/2 -right-[8px] -translate-y-1/2 w-0 h-0 border-y-[7px] border-y-transparent border-l-[7px] border-l-neutral-900" />
              </div>
              
              <p className="text-sm text-neutral-400 mb-1 font-medium">{activeItem.name}</p>
              <p className="text-2xl font-bold text-white mb-3">
                {activeItem.value}<span className="text-sm font-normal text-neutral-400 ml-1">개</span>
              </p>
              
              <div className="pt-3 border-t border-neutral-800">
                <p className="text-xs text-neutral-500 font-medium">
                  전체 대비 비중: {total > 0 ? ((Number(activeItem.value) / total) * 100).toFixed(1) : 0}%
                </p>
              </div>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center border-2 border-dashed border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-400 text-sm">
              <p>차트 조각에 마우스를</p>
              <p>올려보세요</p>
            </div>
          )}
        </div>

        {/* Right: Pie Chart */}
        <div className="h-[250px] w-[250px] md:h-[350px] md:w-[350px] shrink-0">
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
                labelLine={false}
                label={false}
                onMouseEnter={(data) => setActiveItem(data.payload || data)}
                onMouseLeave={() => setActiveItem(null)}
              >
                {data.filter((entry: any) => entry.value > 0).map((entry: any, index: number) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: '12px', paddingTop: '20px' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
