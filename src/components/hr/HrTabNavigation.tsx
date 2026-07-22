"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface HrTabNavigationProps {
  currentTab: string;
  onSwitchTab: (tabKey: string) => void;
}

export function HrTabNavigation({ currentTab, onSwitchTab }: HrTabNavigationProps) {
  const { t } = useLanguage();

  const tabs = [
    { key: "dashboard", label: "인사 대시보드", icon: "📊" },
    { key: "attendance", label: "근태 기록", icon: "⏱" },
    { key: "payroll", label: "급여 명세", icon: "💰" },
    { key: "leave", label: "휴가 관리", icon: "🏖" },
    { key: "staff", label: "직원 관리", icon: "👥" },
  ];

  return (
    <div className="flex gap-1 bg-gray-100 dark:bg-neutral-800 p-1 rounded-lg w-fit flex-wrap">
      {tabs.map((item) => (
        <button
          key={item.key}
          onClick={() => onSwitchTab(item.key)}
          className={`px-4 py-2 rounded-md text-sm font-medium transition cursor-pointer ${
            currentTab === item.key
              ? "bg-white dark:bg-neutral-900 shadow text-indigo-600 dark:text-indigo-400"
              : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
          }`}
        >
          {item.icon} {t(item.label)}
        </button>
      ))}
    </div>
  );
}
