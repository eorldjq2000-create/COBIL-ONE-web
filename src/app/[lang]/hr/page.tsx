import React, { Suspense } from "react";
import { HrClientWrapper } from "./components/HrClientWrapper";

export default function HRPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">로딩 중...</div>}>
      <HrClientWrapper />
    </Suspense>
  );
}
