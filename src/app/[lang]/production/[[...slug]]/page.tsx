import React, { Suspense } from 'react';
import { ProductionClientWrapper } from '../components/ProductionClientWrapper';

export default function ProductionModule() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">로딩 중...</div>}>
      <ProductionClientWrapper />
    </Suspense>
  );
}
