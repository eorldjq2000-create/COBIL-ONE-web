import { Suspense } from 'react';
import { JournalEntriesContent } from './components/JournalEntriesContent';

export default function JournalEntriesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-neutral-400">전표 목록을 불러오는 중...</div>}>
      <JournalEntriesContent />
    </Suspense>
  );
}
