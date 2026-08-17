"use client";

import { SegmentErrorFallback } from "@/components/common/SegmentErrorFallback";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <SegmentErrorFallback error={error} reset={reset} title="SCM/공급망 페이지 오류 발생" />;
}
