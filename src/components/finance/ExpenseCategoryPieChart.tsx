"use client";

import React, { useEffect, useState } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { useLanguage } from "@/contexts/LanguageContext";
import { ExpenseItem } from "@/hooks/useExpenseDashboard";
import { Wallet, ShieldAlert, Layers } from "lucide-react";

interface ExpenseCategoryPieChartProps {
  expenses: ExpenseItem[];
}

export default function ExpenseCategoryPieChart({ expenses }: ExpenseCategoryPieChartProps) {
  const { t, formatCurrency } = useLanguage();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const fixedTotal = expenses
    .filter((e) => e.category === "FIXED")
    .reduce((acc, curr) => acc + (curr.amount ?? 0), 0);

  const variableTotal = expenses
    .filter((e) => e.category === "VARIABLE")
    .reduce((acc, curr) => acc + (curr.amount ?? 0), 0);

  const grandTotal = fixedTotal + variableTotal;

  const data = [
    {
      name: t("fin.fixedExpenses") || "고정 지출",
      value: fixedTotal,
      color: "#6366f1", // Indigo
    },
    {
      name: t("fin.variableExpenses") || "변동 지출",
      value: variableTotal,
      color: "#ec4899", // Pink
    },
  ];

  if (grandTotal === 0) {
    data[0].value = 1; // Visual fallback if no data
  }

  const fixedRatio = grandTotal > 0 ? ((fixedTotal / grandTotal) * 100).toFixed(1) : "0";
  const variableRatio = grandTotal > 0 ? ((variableTotal / grandTotal) * 100).toFixed(1) : "0";

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm flex flex-col justify-between min-h-[280px]">
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-neutral-500 dark:text-neutral-400">
            {t("fin.categoryBreakdown") || "지출 카테고리 비율"}
          </h3>
          <div className="p-2 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg text-indigo-600">
            <Layers className="w-5 h-5" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="bg-indigo-50/50 dark:bg-indigo-950/30 p-3 rounded-xl border border-indigo-100 dark:border-indigo-900/40">
            <div className="flex items-center gap-1.5 mb-1">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block" />
              <span className="text-xs font-bold text-neutral-600 dark:text-neutral-300">
                {t("fin.fixedExpenses") || "고정 지출"}
              </span>
            </div>
            <p className="text-base font-black text-neutral-900 dark:text-white font-mono">
              {formatCurrency(fixedTotal)}
            </p>
            <p className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 mt-0.5">
              {fixedRatio}%
            </p>
          </div>

          <div className="bg-pink-50/50 dark:bg-pink-950/30 p-3 rounded-xl border border-pink-100 dark:border-pink-900/40">
            <div className="flex items-center gap-1.5 mb-1">
              <span className="w-2.5 h-2.5 rounded-full bg-pink-500 inline-block" />
              <span className="text-xs font-bold text-neutral-600 dark:text-neutral-300">
                {t("fin.variableExpenses") || "변동 지출"}
              </span>
            </div>
            <p className="text-base font-black text-neutral-900 dark:text-white font-mono">
              {formatCurrency(variableTotal)}
            </p>
            <p className="text-[10px] font-semibold text-pink-600 dark:text-pink-400 mt-0.5">
              {variableRatio}%
            </p>
          </div>
        </div>
      </div>

      <div className="w-full h-[110px]">
        {mounted && (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Tooltip
                formatter={(value: any) => [formatCurrency(Number(value)), ""]}
                contentStyle={{
                  backgroundColor: "rgba(255,255,255,0.95)",
                  borderRadius: "12px",
                  border: "none",
                  boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1)",
                }}
              />
              <Pie
                data={data}
                cx="50%"
                cy="50%"
                innerRadius={30}
                outerRadius={45}
                paddingAngle={4}
                dataKey="value"
              >
                {data.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
