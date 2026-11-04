import React from 'react';

export function GlobalLoadingUI() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[400px] p-6 text-center">
      <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mb-4" />
      <p className="text-sm font-medium text-gray-500 dark:text-gray-400">
        데이터를 불러오는 중입니다...
      </p>
    </div>
  );
}
