"use client";

// /warehouse/transactions 전용 독립 페이지
// TransactionsContent 컴포넌트를 직접 렌더링합니다.

import { Suspense } from "react";
import TransactionsContent from "@/components/warehouse/TransactionsContent";

export default function TransactionsPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full" />
      </div>
    }>
      <TransactionsContent />
    </Suspense>
  );
}
