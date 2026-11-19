"use client";

import { SegmentErrorFallback } from "@/components/common/SegmentErrorFallback";
import { useLanguage } from "@/contexts/LanguageContext";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLanguage();
  return <SegmentErrorFallback error={error} reset={reset} title={t("거래처 포털 페이지 오류 발생")} />;
}
