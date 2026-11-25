'use client';

import dynamic from 'next/dynamic';
import type { UniverSpreadsheetProps } from './UniverSpreadsheet';

export const DynamicUniverSheet = dynamic<UniverSpreadsheetProps>(
  () => import('./UniverSpreadsheet').then((m) => m.UniverSpreadsheet),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center min-h-[480px] w-full border rounded text-sm text-muted-foreground">
        스프레드시트를 불러오는 중입니다...
      </div>
    ),
  }
);

export default DynamicUniverSheet;
