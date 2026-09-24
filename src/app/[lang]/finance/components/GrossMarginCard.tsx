"use client";

import React from "react";
import { PieChart } from "lucide-react";
import dynamic from "next/dynamic";
import { useLanguage } from "@/contexts/LanguageContext";
import { marginVerdict } from "./financeCardCopy";

const ResponsiveLineChart = dynamic(
  () =>
    import("recharts").then((mod) => {
      const { LineChart, Line, ResponsiveContainer, Tooltip } = mod;
      return function ChartWrapper({ data }: { data: any[] }) {
        return (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <Tooltip
                contentStyle={{
                  backgroundColor: "rgba(255,255,255,0.9)",
                  borderRadius: "8px",
                  border: "none",
                  boxShadow: "0 4px 6px -1px rgba(0,0,0,0.1)",
                }}
                itemStyle={{ color: "#059669", fontWeight: "bold" }}
                labelStyle={{ display: "none" }}
              />
              <Line
                type="monotone"
                dataKey="margin"
                stroke="#10b981"
                strokeWidth={3}
                dot={{ r: 3, fill: "#10b981", strokeWidth: 2, stroke: "#fff" }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        );
      };
    }),
  {
    ssr: false,
    loading: () => <div className="w-full h-full bg-neutral-100 dark:bg-neutral-800 animate-pulse rounded-xl" />,
  }
);

interface GrossMarginCardProps {
  marginData: any[];
}

export function GrossMarginCard({ marginData }: GrossMarginCardProps) {
  const { t } = useLanguage();
  const numericMargins = marginData.map((d) => (typeof d === "number" ? d : d?.margin ?? 0));
  const verdict = marginVerdict(numericMargins);

  return (
    <div className="md:col-span-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-8 shadow-sm flex flex-col justify-between min-h-[280px]">
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-neutral-500 dark:text-neutral-400">
            {t("fin.grossMargin") || "매출 총이익률"}
          </h3>
          <div className="p-2 bg-emerald-50 dark:bg-emerald-900/30 rounded-lg text-emerald-600">
            <PieChart className="w-5 h-5" />
          </div>
        </div>

        <div className="mb-2">
          <div className="flex items-end gap-3 mb-1">
            <span className="text-4xl font-black text-neutral-900 dark:text-white font-mono">
              {marginData.length > 0 ? marginData[marginData.length - 1].margin : 0}%
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-neutral-500 font-bold text-xs">
            <span>
              {verdict === "above"
                ? t("fin.aboveAvg") || "업계 평균(35%) 상회"
                : t("fin.belowAvg") || "업계 평균(35%) 하회"}
            </span>
          </div>
        </div>
      </div>

      <div className="w-full h-[80px] -ml-2">
        <ResponsiveLineChart data={marginData} />
      </div>
    </div>
  );
}
