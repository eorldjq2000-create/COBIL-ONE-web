import React from 'react';

export default function AnalyticsChartSkeleton() {
  return (
    <div className="w-full h-72 bg-slate-100 dark:bg-neutral-800 rounded-2xl animate-pulse p-6 flex flex-col justify-between">
      <div className="flex justify-between items-center">
        <div className="h-5 bg-slate-200 dark:bg-neutral-700 rounded w-1/3"></div>
        <div className="h-5 bg-slate-200 dark:bg-neutral-700 rounded w-1/6"></div>
      </div>
      <div className="space-y-3 my-auto">
        <div className="h-4 bg-slate-200 dark:bg-neutral-700 rounded w-full"></div>
        <div className="h-4 bg-slate-200 dark:bg-neutral-700 rounded w-5/6"></div>
        <div className="h-4 bg-slate-200 dark:bg-neutral-700 rounded w-4/6"></div>
      </div>
      <div className="h-8 bg-slate-200 dark:bg-neutral-700 rounded w-1/4 self-end"></div>
    </div>
  );
}
