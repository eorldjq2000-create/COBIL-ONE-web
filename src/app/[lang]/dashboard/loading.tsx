import React from 'react';

export default function DashboardLoading() {
  return (
    <div className="p-8 space-y-6 max-w-7xl mx-auto animate-pulse">
      <div className="h-16 bg-neutral-200 dark:bg-neutral-800 rounded-2xl w-full" />
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="h-28 bg-neutral-200 dark:bg-neutral-800 rounded-2xl" />
        ))}
      </div>
      <div className="h-96 bg-neutral-200 dark:bg-neutral-800 rounded-2xl w-full" />
    </div>
  );
}
