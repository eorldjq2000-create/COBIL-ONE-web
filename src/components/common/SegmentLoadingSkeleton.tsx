import React from 'react';

export function SegmentLoadingSkeleton({ title = '데이터를 불러오는 중입니다...' }: { title?: string }) {
  return (
    <div className="w-full h-full min-h-[400px] p-6 space-y-6 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-6 w-48 bg-neutral-200 dark:bg-neutral-800 rounded-md" />
          <div className="h-4 w-32 bg-neutral-100 dark:bg-neutral-900 rounded-md" />
        </div>
        <div className="h-9 w-24 bg-neutral-200 dark:bg-neutral-800 rounded-md" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-28 bg-neutral-200 dark:bg-neutral-800 rounded-xl p-4 space-y-3">
          <div className="h-4 w-20 bg-neutral-300 dark:bg-neutral-700 rounded" />
          <div className="h-8 w-32 bg-neutral-300 dark:bg-neutral-700 rounded" />
        </div>
        <div className="h-28 bg-neutral-200 dark:bg-neutral-800 rounded-xl p-4 space-y-3">
          <div className="h-4 w-20 bg-neutral-300 dark:bg-neutral-700 rounded" />
          <div className="h-8 w-32 bg-neutral-300 dark:bg-neutral-700 rounded" />
        </div>
        <div className="h-28 bg-neutral-200 dark:bg-neutral-800 rounded-xl p-4 space-y-3">
          <div className="h-4 w-20 bg-neutral-300 dark:bg-neutral-700 rounded" />
          <div className="h-8 w-32 bg-neutral-300 dark:bg-neutral-700 rounded" />
        </div>
      </div>

      <div className="h-64 bg-neutral-200 dark:bg-neutral-800 rounded-xl p-4 space-y-4">
        <div className="h-5 w-40 bg-neutral-300 dark:bg-neutral-700 rounded" />
        <div className="space-y-2">
          <div className="h-10 bg-neutral-300/60 dark:bg-neutral-700/60 rounded" />
          <div className="h-10 bg-neutral-300/40 dark:bg-neutral-700/40 rounded" />
          <div className="h-10 bg-neutral-300/30 dark:bg-neutral-700/30 rounded" />
        </div>
      </div>

      <div className="text-center text-xs text-neutral-400 dark:text-neutral-500 pt-2">
        {title}
      </div>
    </div>
  );
}
