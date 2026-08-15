"use client";

import React from "react";

export function FinanceSkeleton() {
  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6 animate-pulse">
      <div className="h-16 bg-neutral-200 dark:bg-neutral-800 rounded-xl" />
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        <div className="md:col-span-8 h-[280px] bg-neutral-200 dark:bg-neutral-800 rounded-3xl" />
        <div className="md:col-span-4 h-[280px] bg-neutral-200 dark:bg-neutral-800 rounded-3xl" />
        <div className="md:col-span-12 h-64 bg-neutral-200 dark:bg-neutral-800 rounded-3xl" />
      </div>
    </div>
  );
}
